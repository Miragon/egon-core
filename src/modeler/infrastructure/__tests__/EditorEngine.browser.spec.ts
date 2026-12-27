import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";
import type { ModuleDeclaration } from "didi";

import { aStory } from "../../../__tests__/builders/aStory";
import { swapOnNextImport } from "../../../__tests__/helpers/swapOnNextImport";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../../shared/infrastructure/debounce";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type {
    ColorPickerProvider,
    ColorPickerRequest,
} from "../../service/ColorPickerProvider";
import type { ColorPickerCoordinator } from "../color-picker/ColorPickerCoordinator";
import { EditorEngine } from "../EditorEngine";

/**
 * The engine is the one assembly of the editor sessions, the modeler port,
 * the icon port and the color picker (ADR ARC-6): all of them work on the
 * session the user sees, and all of them go with the engine.
 *
 * Browser tier (ADR TST-2): every case draws a story on a real canvas.
 */

const ROBOT = '<svg viewBox="0 0 24 24"><rect width="24" height="24"/></svg>';

let mounted: { engine: EditorEngine; container: HTMLElement }[] = [];

afterEach(() => {
    vi.restoreAllMocks();
    mounted.forEach(({ engine, container }) => {
        engine.destroy();
        container.remove();
    });
    mounted = [];
});

function mount(
    colorPicker: ColorPickerProvider | false = false,
    additionalModules: ModuleDeclaration[] = [],
): { engine: EditorEngine; container: HTMLElement } {
    const container = document.createElement("div");
    Object.assign(container.style, { width: "800px", height: "600px" });
    document.body.appendChild(container);
    const engine = new EditorEngine(container, {
        colorPicker,
        additionalModules: [
            { [HOST_EVENT_DEBOUNCE_CONFIG]: ["value", { debounceMs: 0 }] },
            ...additionalModules,
        ],
    });
    const client = { engine, container };
    mounted.push(client);
    return client;
}

function storyWith(actorId: string): DomainStoryDocument {
    return aStory()
        .actor(actorId, { label: "Alice", at: { x: 200, y: 200 } })
        .toDocument({});
}

/** Records each request; `pick` answers the last one. */
function hostPicker() {
    const requests: ColorPickerRequest[] = [];
    let pick: (color: string | null) => void = () => {};
    const dispose = vi.fn();
    const provider: ColorPickerProvider = (request) => {
        requests.push(request);
        return {
            result: new Promise((resolve) => {
                pick = resolve;
            }),
            dispose,
        };
    };
    return {
        provider,
        requests,
        dispose,
        pick: async (color: string) => {
            pick(color);
            await nextTask();
        },
    };
}

function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

function requestColorFor(engine: EditorEngine, id: string): boolean {
    const { diagram } = engine.liveSession();
    const element = diagram
        .get<ElementRegistry>("elementRegistry")
        .get(id) as Shape;
    diagram.get<Selection>("selection").select(element);
    return diagram
        .get<ColorPickerCoordinator>("domainStoryColorPickerCoordinator")
        .request(element);
}

function colorOf(engine: EditorEngine, id: string): string | undefined {
    const record = engine.modeler
        .export()
        .domainStory.businessObjects.find(
            (element) => (element as { id: string }).id === id,
        );
    return (record as { pickedColor?: string }).pickedColor;
}

describe("what the engine assembles", () => {
    it("works on the session an import promoted, the color picker included", async () => {
        const picker = hostPicker();
        const { engine } = mount(picker.provider);
        engine.modeler.import(storyWith("before"));
        const before = engine.liveSession();
        const sessionsHeard: unknown[] = [];
        engine.onSessionChanged(({ previous, current }) =>
            sessionsHeard.push([previous, current]),
        );
        const iconsChanged = vi.fn();
        engine.icons.onIconsChanged(iconsChanged);
        swapOnNextImport(before.diagram.get<CommandStack>("commandStack"));

        engine.modeler.import(storyWith("after"));
        await nextTask();
        iconsChanged.mockClear();
        engine.icons.addIcon("actor", "Robot", ROBOT);
        await nextTask();
        requestColorFor(engine, "after");
        await picker.pick("#ff0000");

        const live = engine.liveSession();
        expect(live).not.toBe(before);
        expect(sessionsHeard).toEqual([[before, live]]);
        expect(iconsChanged).toHaveBeenCalledTimes(1);
        expect(engine.icons.hasIcon("actor", "Robot")).toBe(true);
        expect(colorOf(engine, "after")).toBe("#ff0000");
    });

    it("has no color picker and no entry for one when told so", () => {
        const { engine } = mount(false);
        engine.modeler.import(storyWith("alice"));
        const { diagram } = engine.liveSession();
        const alice = diagram
            .get<ElementRegistry>("elementRegistry")
            .get("alice") as Shape;

        const entries = diagram
            .get<ContextPad>("contextPad")
            .getEntries(alice) as Record<string, unknown>;

        expect(Object.keys(entries)).not.toContain("colorChange");
        expect(Object.keys(entries)).toContain("delete");
    });

    it("changes no story when the icon set of a new client is loaded, unlike an edit of it", () => {
        const { engine } = mount();
        const { eventBus } = engine.liveSession();
        const edited = vi.fn();
        eventBus.on("dst.iconSet.edited", () => edited());

        engine.setUpIcons({ actors: { Robot: ROBOT } });
        expect(edited).not.toHaveBeenCalled();
        expect(engine.icons.hasIcon("actor", "Robot")).toBe(true);

        engine.icons.loadIcons({ actors: {} });
        expect(edited).toHaveBeenCalledTimes(1);
    });

    it("returns what an import read, the connections its repair dropped included", () => {
        const { engine } = mount();
        const { iconSet, domainStory } = storyWith("alice");
        const dangling = {
            type: "domainStory:activity",
            id: "dangling",
            name: "",
            number: 1,
            source: "alice",
            target: "nobody",
            waypoints: [
                { x: 200, y: 200 },
                { x: 400, y: 200 },
            ],
        };
        const document: DomainStoryDocument = {
            iconSet,
            domainStory: {
                ...domainStory,
                businessObjects: [...domainStory.businessObjects, dangling],
            },
        };

        const read = engine.modeler.runImport(() => ({
            ...engine.modeler.replaceStory(document),
            warnings: [],
        }));

        expect(read).toMatchObject({
            importedVersion: "4.0.0",
            removedConnectionIds: ["dangling"],
        });
    });
});

describe("an engine that cannot be assembled", () => {
    it("throws the failure and leaves nothing in the container when a port cannot be made", () => {
        const container = document.createElement("div");
        document.body.appendChild(container);
        const failure = new Error("injected port failure");
        const destroyed = vi.fn();
        function hearDestroy(eventBus: EventBus): void {
            eventBus.on("diagram.destroy", () => destroyed());
        }
        hearDestroy.$inject = ["eventBus"];

        try {
            expect(
                () =>
                    new EditorEngine(container, {
                        colorPicker: false,
                        additionalModules: [
                            { __init__: [hearDestroy] },
                            {
                                // Read by the ports, not by the session.
                                [HOST_EVENT_DEBOUNCE_CONFIG]: [
                                    "factory",
                                    () => {
                                        throw failure;
                                    },
                                ],
                            },
                        ],
                    }),
            ).toThrow(failure);

            expect(destroyed).toHaveBeenCalledTimes(1);
            expect(container.childNodes).toHaveLength(0);
        } finally {
            container.remove();
        }
    });
});

describe("destroying the engine", () => {
    it("closes the host's picker, silences both ports and empties the container", async () => {
        const picker = hostPicker();
        const { engine, container } = mount(picker.provider);
        engine.modeler.import(storyWith("alice"));
        await nextTask();
        const heard = vi.fn();
        engine.modeler.onStoryChanged(heard);
        engine.icons.onIconsChanged(heard);
        // Both deliveries are still pending when the engine goes.
        engine.icons.addIcon("actor", "Robot", ROBOT);
        requestColorFor(engine, "alice");

        engine.destroy();
        await nextTask();

        expect(picker.requests).toHaveLength(1);
        expect(picker.requests[0]!.signal.aborted).toBe(true);
        expect(picker.dispose).toHaveBeenCalledTimes(1);
        expect(heard).not.toHaveBeenCalled();
        expect(container.childNodes).toHaveLength(0);
    });

    it("lets go of everything when a step fails, and throws that failure", () => {
        const picker = hostPicker();
        const { engine, container } = mount(picker.provider);
        const failure = new Error("injected icon port failure");
        vi.spyOn(engine.icons, "destroy").mockImplementation(() => {
            throw failure;
        });

        expect(() => engine.destroy()).toThrow(failure);

        expect(container.childNodes).toHaveLength(0);
    });

    it("hands an error of the session's own cleanup to the given reporter", () => {
        const failure = new Error("injected module failure");
        function failOnDestroy(eventBus: EventBus): void {
            eventBus.on("diagram.destroy", () => {
                throw failure;
            });
        }
        failOnDestroy.$inject = ["eventBus"];
        const { engine, container } = mount(false, [
            { __init__: [failOnDestroy] },
        ]);
        const reported = vi.fn();

        engine.destroy(reported);

        expect(reported.mock.calls).toEqual([[failure]]);
        expect(container.childNodes).toHaveLength(0);
    });

    it("does nothing the second time", () => {
        const { engine } = mount();
        const destroyed = vi.fn();
        engine.liveSession().eventBus.on("diagram.destroy", () => destroyed());

        engine.destroy();
        engine.destroy();

        expect(destroyed).toHaveBeenCalledTimes(1);
    });
});
