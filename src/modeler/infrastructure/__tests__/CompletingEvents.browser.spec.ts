import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Injector, ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type {
    Connection,
    Element as CanvasElement,
    Shape,
} from "diagram-js/lib/model/Types";

import { starterIcons } from "../../../icons";
import { aStory } from "../../../__tests__/builders/aStory";
import { canvasEvent } from "../../../__tests__/helpers/canvasEvent";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    centreOf,
    clickOn,
    clientPointOf,
    pressOn,
    type ClientPoint,
} from "../../../__tests__/helpers/pointer";
import { ElementType } from "../../../story/domain/elementTypes";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type {
    ColorPickerHandle,
    ColorPickerProvider,
} from "../../service/ColorPickerProvider";
import { createCollaborativeModeler } from "../collaborative/createCollaborativeModeler";
import filingAnInvoice from "../collaborative/__tests__/fixtures/filing-an-invoice.egn?raw";
import type { BendpointHandles } from "../bendpoints/BendpointHandles";
import type { DomainStoryModeling } from "../modeling/DomainStoryModeling";

/**
 * An extension module whose listener stops an event the core relies on
 * cannot skip the core's listeners, diagram-js's own or those of another
 * module: the stop is ignored and reported (ADR ARC-10). One case per event,
 * each with what a host would miss otherwise. Browser tier (ADR TST-2):
 * every case drives diagram-js's own event bus, commands and pointer
 * handling on a real canvas.
 */

/** Above every listener of the core and of diagram-js. */
const ABOVE_EVERY_LISTENER = 3000;

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

type Stop = (event: { preventDefault(): void }) => unknown;

const RETURNS_A_VALUE: Stop = () => ({ stopped: true });

const PREVENTS_THE_DEFAULT: Stop = (event) => {
    event.preventDefault();
};

/**
 * An extension module that stops `eventName` on the raw bus, out of the
 * core's reach, as a forwarding arrow such as `() => cache.clear()` does.
 */
function stopper(
    eventName: string,
    priority = ABOVE_EVERY_LISTENER,
    stop: Stop = RETURNS_A_VALUE,
): ModuleDeclaration {
    function stopEvent(eventBus: EventBus): void {
        eventBus.on(eventName, priority, stop);
    }
    stopEvent.$inject = ["eventBus"];
    return { __init__: [stopEvent] };
}

/** Records the names of the events it hears, at the given priority. */
function recorder(
    eventName: string,
    priority: number,
): { module: ModuleDeclaration; heard: string[] } {
    const heard: string[] = [];
    function record(eventBus: EventBus): void {
        eventBus.on(eventName, priority, (event: { type: string }) => {
            heard.push(event.type);
        });
    }
    record.$inject = ["eventBus"];
    return { module: { __init__: [record] }, heard };
}

function story(title: string, prefix = "first"): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor(`${prefix}_actor`, { label: "Alice", at: { x: 200, y: 200 } })
        .workObject(`${prefix}_invoice`, {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .activity(`${prefix}_actor`, `${prefix}_invoice`, {
            id: `${prefix}_writes`,
            label: "writes",
            number: 1,
        })
        .toDocument({});
}

function unconnectedStory(): DomainStoryDocument {
    return aStory()
        .titled("unconnected")
        .actor("first_actor", { label: "Alice", at: { x: 200, y: 200 } })
        .workObject("first_invoice", {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .toDocument({});
}

function damagedStory(): DomainStoryDocument {
    const document = story("damaged");
    const activity = document.domainStory.businessObjects.find(
        (record) => (record as { id: string }).id === "first_writes",
    ) as { target: string };
    activity.target = "missing";
    return document;
}

function elementIds(diagram: TestDiagram): string[] {
    return (
        diagram.client.export().domainStory.businessObjects as { id: string }[]
    )
        .map(({ id }) => id)
        .sort();
}

function elementOf<T extends CanvasElement>(
    diagram: TestDiagram,
    id: string,
): T {
    return diagram.services
        .get<ElementRegistry>("elementRegistry")
        .get(id) as T;
}

function graphicsOf(diagram: TestDiagram, id: string): SVGElement {
    return diagram.services
        .get<ElementRegistry>("elementRegistry")
        .getGraphics(id);
}

function modelingOf(diagram: TestDiagram): DomainStoryModeling {
    return diagram.services.get<DomainStoryModeling>("modeling");
}

function canvasOf(diagram: TestDiagram): Canvas {
    return diagram.services.get<Canvas>("canvas");
}

function emptyCanvas(diagram: TestDiagram): SVGElement {
    const canvas = canvasOf(diagram);
    return graphicsOf(diagram, canvas.getRootElement().id);
}

function canvasPoint(
    diagram: TestDiagram,
    point: { x: number; y: number },
): ClientPoint {
    return clientPointOf(canvasOf(diagram), point);
}

function stoppedMessage(eventName: string): string {
    return `An extension module stopped ${eventName}:`;
}

/** The reports of a stop of `eventName` that reached `reportError`. */
function reportsOf(
    reported: ReturnType<typeof vi.fn>,
    eventName: string,
): unknown[] {
    return reported.mock.calls
        .map(([error]) => error)
        .filter(
            (error) =>
                error instanceof Error &&
                error.message.startsWith(stoppedMessage(eventName)),
        );
}

function pendingPickers(): {
    provider: ColorPickerProvider;
    disposed: () => number;
} {
    let disposed = 0;
    const provider: ColorPickerProvider = () => {
        const handle: ColorPickerHandle = {
            result: new Promise<string | null>(() => {}),
            dispose: () => {
                disposed += 1;
            },
        };
        return handle;
    };
    return { provider, disposed: () => disposed };
}

function countResizeObservers(): { created: number; disconnected: number } {
    const counts = { created: 0, disconnected: 0 };
    const Original = globalThis.ResizeObserver;
    class CountingResizeObserver extends Original {
        constructor(callback: ResizeObserverCallback) {
            super(callback);
            counts.created += 1;
        }

        override disconnect(): void {
            counts.disconnected += 1;
            super.disconnect();
        }
    }
    vi.stubGlobal("ResizeObserver", CountingResizeObserver);
    return counts;
}

interface MountedCollaborative {
    readonly modeler: CollaborativeModeler;
    readonly host: HTMLElement;
    readonly sessions: Injector[];
}

describe("an event the core relies on, which an extension module stops", () => {
    const diagrams: TestDiagram[] = [];
    const collaborative: MountedCollaborative[] = [];
    let reported: ReturnType<typeof vi.fn>;

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        collaborative.splice(0).forEach(({ modeler, host }) => {
            modeler.destroy();
            host.parentElement?.remove();
        });
        vi.unstubAllGlobals();
    });

    async function mount(
        modules: ModuleDeclaration[],
        config: Parameters<typeof createTestDiagram>[0] = {},
    ): Promise<TestDiagram> {
        reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const diagram = await createTestDiagram(config, modules);
        diagrams.push(diagram);
        return diagram;
    }

    function mountCollaborative(
        modules: ModuleDeclaration[],
    ): MountedCollaborative {
        reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const sessions: Injector[] = [];
        function recordSession(injector: Injector, eventBus: EventBus): void {
            sessions.push(injector);
            eventBus.on("diagram.destroy", () => {
                sessions.splice(sessions.indexOf(injector), 1);
            });
        }
        recordSession.$inject = ["injector", "eventBus"];
        const modeler = createCollaborativeModeler({
            additionalModules: [{ __init__: [recordSession] }, ...modules],
        });
        const host = attachedHost(800, 600);
        modeler.attachTo(host);
        const mounted = { modeler, host, sessions };
        collaborative.push(mounted);
        return mounted;
    }

    it("diagram.destroy: the bus keeps no listener, and the client's resize observers are disconnected", async () => {
        const observers = countResizeObservers();
        const diagram = await mount([stopper("diagram.destroy")]);
        diagram.client.import(story("before"));
        diagram.client.import(story("after", "second"));
        const eventBus = diagram.services.get<EventBus>("eventBus");

        diagram.client.destroy();

        expect(
            Object.keys(
                (eventBus as unknown as { _listeners: object })._listeners,
            ),
        ).toEqual([]);
        expect(observers.created).toBeGreaterThan(0);
        expect(observers.disconnected).toBe(observers.created);
        expect(reportsOf(reported, "diagram.destroy")).toHaveLength(1);
    });

    it("diagram.destroy: a stop the teardown of a failed session creation swallows is still reported when the client is destroyed", async () => {
        const module = { stopping: false, failNext: false };
        function stopAndFail(eventBus: EventBus): void {
            eventBus.on("diagram.destroy", ABOVE_EVERY_LISTENER, () =>
                module.stopping ? { stopped: true } : undefined,
            );
            if (module.failNext) {
                module.failNext = false;
                throw new Error("the extension module failed");
            }
        }
        stopAndFail.$inject = ["eventBus"];
        const diagram = await mount([{ __init__: [stopAndFail] }]);
        diagram.client.import(story("before"));
        module.stopping = true;
        module.failNext = true;
        expect(() => diagram.client.import(story("after", "second"))).toThrow(
            "the extension module failed",
        );
        expect(reportsOf(reported, "diagram.destroy")).toHaveLength(0);

        diagram.client.destroy();

        expect(reportsOf(reported, "diagram.destroy")).toHaveLength(1);
    });

    it("diagram.clear: the import succeeds and shows only the new story, with one report", async () => {
        const diagram = await mount([stopper("diagram.clear")]);
        diagram.client.import(story("before"));
        const svg = diagram.container.querySelector(".djs-container > svg");

        expect(() =>
            diagram.client.import(story("after", "second")),
        ).not.toThrow();

        expect(elementIds(diagram)).toEqual([
            "second_actor",
            "second_invoice",
            "second_writes",
        ]);
        expect(
            diagram.container.querySelectorAll('[data-element-id^="first_"]'),
        ).toHaveLength(0);
        expect(diagram.container.querySelector(".djs-container > svg")).toBe(
            svg,
        );
        expect(reportsOf(reported, "diagram.clear")).toHaveLength(1);
    });

    it("commandStack.changed: story.changed and labels.changed still reach the host", async () => {
        const diagram = await mount([stopper("commandStack.changed")]);
        diagram.client.import(story("before"));
        await diagram.events.flush();
        const storyChanged = diagram.events.next("story.changed");
        const labelsChanged = diagram.events.next("labels.changed");

        modelingOf(diagram).updateLabel(
            elementOf<Shape>(diagram, "first_invoice"),
            "Bill",
        );

        await expect(storyChanged).resolves.toBeUndefined();
        await expect(labelsChanged).resolves.toEqual(
            expect.objectContaining({
                workObjects: [expect.objectContaining({ label: "Bill" })],
            }),
        );
        expect(reportsOf(reported, "commandStack.changed")).toHaveLength(1);
    });

    it("commandStack.changed: the collaborative onContentChanged still reaches the host", async () => {
        const client = mountCollaborative([stopper("commandStack.changed")]);
        await client.modeler.importText(filingAnInvoice);
        let contentChanges = 0;
        client.modeler.onContentChanged(() => {
            contentChanges += 1;
        });
        const session = client.sessions[0]!;
        const actor = session
            .get<ElementRegistry>("elementRegistry")
            .get("shape_3001") as Shape;

        session
            .get<DomainStoryModeling>("modeling")
            .moveShape(actor, { x: 20, y: 0 });

        expect(contentChanges).toBe(1);
        expect(reportsOf(reported, "commandStack.changed")).toHaveLength(1);
    });

    it("elements.changed: the changed element is drawn again", async () => {
        const diagram = await mount([stopper("elements.changed")]);
        diagram.client.import(story("before"));

        modelingOf(diagram).updateLabel(
            elementOf<Shape>(diagram, "first_invoice"),
            "Bill",
        );

        expect(graphicsOf(diagram, "first_invoice").textContent).toContain(
            "Bill",
        );
        expect(reportsOf(reported, "elements.changed")).toHaveLength(1);
    });

    it("shape.changed at 2000: the element is drawn again, and an element.changed listener at 500 runs", async () => {
        const elementChanged = recorder("element.changed", 500);
        const diagram = await mount([
            stopper("shape.changed", 2000),
            elementChanged.module,
        ]);
        diagram.client.import(story("before"));
        elementChanged.heard.length = 0;

        modelingOf(diagram).updateLabel(
            elementOf<Shape>(diagram, "first_invoice"),
            "Bill",
        );

        expect(graphicsOf(diagram, "first_invoice").textContent).toContain(
            "Bill",
        );
        expect(elementChanged.heard).toContain("element.changed");
        expect(reportsOf(reported, "shape.changed")).toHaveLength(1);
    });

    it("canvas.viewbox.changed: viewport.changed reaches the host", async () => {
        const diagram = await mount([stopper("canvas.viewbox.changed")]);
        diagram.client.import(story("before"));
        await diagram.events.flush();
        const viewportChanged = diagram.events.next("viewport.changed");
        const { x, y, width, height } = diagram.client.getViewport();

        diagram.client.setViewport({
            x: x + 50,
            y: y + 50,
            width: width / 2,
            height: height / 2,
        });

        await expect(viewportChanged).resolves.toEqual(
            expect.objectContaining({ x: x + 50, y: y + 50 }),
        );
        expect(reportsOf(reported, "canvas.viewbox.changed")).toHaveLength(1);
    });

    it("dst.import.repaired: import.repaired reaches the host", async () => {
        const diagram = await mount([stopper("dst.import.repaired")]);
        const repaired = vi.fn();
        diagram.client.on("import.repaired", repaired);

        diagram.client.import(damagedStory());

        expect(repaired).toHaveBeenCalledWith({
            removedConnectionIds: ["first_writes"],
        });
        expect(reportsOf(reported, "dst.import.repaired")).toHaveLength(1);
    });

    it("dst.import.committed: labels.changed reaches the host after the import", async () => {
        const diagram = await mount([stopper("dst.import.committed")]);
        const labelsChanged = diagram.events.next("labels.changed");

        diagram.client.import(story("before"));

        await expect(labelsChanged).resolves.toEqual(
            expect.objectContaining({
                workObjects: [expect.objectContaining({ label: "Invoice" })],
            }),
        );
        expect(reportsOf(reported, "dst.import.committed")).toHaveLength(1);
    });

    it("dst.config.changed: icons.changed reaches the host after the import", async () => {
        const diagram = await mount([stopper("dst.config.changed")]);
        const iconsChanged = diagram.events.next("icons.changed");

        diagram.client.import(story("before"));

        await expect(iconsChanged).resolves.toBeDefined();
        expect(reportsOf(reported, "dst.config.changed")).toHaveLength(1);
    });

    it("commandStack.connection.create.executed at 2000: the new activity gets its sequence number", async () => {
        const diagram = await mount([
            stopper("commandStack.connection.create.executed", 2000),
        ]);
        diagram.client.import(unconnectedStory());

        const activity = modelingOf(diagram).connect(
            elementOf<Shape>(diagram, "first_actor"),
            elementOf<Shape>(diagram, "first_invoice"),
            { type: ElementType.ACTIVITY } as Partial<Connection>,
        ) as Connection;

        expect(activity.businessObject.number).toBe(1);
        expect(
            reportsOf(reported, "commandStack.connection.create.executed"),
        ).toHaveLength(1);
    });

    it("drag.ended: the gesture ends, and a host operation deferred until then runs", async () => {
        const client = mountCollaborative([stopper("drag.ended")]);
        await client.modeler.importText(filingAnInvoice);
        const hit = client.host.querySelector(
            '[data-element-id="shape_3001"] .djs-hit',
        )!;
        const at = centreOf(hit);
        const pointer = pressOn(hit, at);
        pointer.moveTo({
            clientX: at.clientX + PAST_DRAG_THRESHOLD,
            clientY: at.clientY,
        });
        expect(client.modeler.interaction!.active()).toBe(true);
        const deferred = vi.fn();
        client.modeler.interaction!.onChange((running) => {
            if (!running) deferred();
        });

        pointer.release();

        expect(client.modeler.interaction!.active()).toBe(false);
        expect(deferred).toHaveBeenCalledTimes(1);
        expect(reportsOf(reported, "drag.ended")).toHaveLength(1);
    });

    it("drag.cleanup prevented: hand.move.cleanup runs, and the hand-pan anchor lets go of the pan", async () => {
        const handCleanup = recorder("hand.move.cleanup", 1000);
        const diagram = await mount([
            stopper("drag.cleanup", ABOVE_EVERY_LISTENER, PREVENTS_THE_DEFAULT),
            handCleanup.module,
        ]);
        diagram.client.import(story("before"));
        diagram.services
            .get<EditorActions>("editorActions")
            .trigger("handTool", {});
        const at = canvasPoint(diagram, { x: 300, y: 400 });
        const pan = pressOn(emptyCanvas(diagram), at);
        pan.moveTo({
            clientX: at.clientX + PAST_DRAG_THRESHOLD,
            clientY: at.clientY,
        });

        pan.release();

        expect(handCleanup.heard).toEqual(["hand.move.cleanup"]);
        const anchor = diagram.services.get<{
            viewThePanLeft: unknown;
            pointerWas: unknown;
        }>("handPanAnchor");
        expect(anchor.viewThePanLeft).toBeUndefined();
        expect(anchor.pointerWas).toBeUndefined();
        expect(reportsOf(reported, "drag.cleanup")).toHaveLength(1);
    });

    it("bendpoint.move.end stopped, which stays allowed: the connection shows again", async () => {
        const diagram = await mount([stopper("bendpoint.move.end")]);
        diagram.client.import(story("before"));
        const canvas = canvasOf(diagram);
        const connection = elementOf<Connection>(diagram, "first_writes");
        const dragging = diagram.services.get<Dragging>("dragging");
        dragging.setOptions({ manual: true });
        const [start, end] = connection.waypoints;
        const middle = { x: (start!.x + end!.x) / 2, y: start!.y };

        diagram.services
            .get<BendpointMove>("bendpointMove")
            .start(canvasEvent(canvas, middle), connection, 1, true);
        (dragging.move as (event: unknown) => void)(
            canvasEvent(canvas, { x: middle.x, y: middle.y + 60 }),
        );
        expect(canvas.hasMarker(connection, "djs-element-hidden")).toBe(true);
        (dragging.end as () => void)();

        expect(canvas.hasMarker(connection, "djs-element-hidden")).toBe(false);
        expect(reported).not.toHaveBeenCalled();
    });

    it("selection.changed: the open color picker closes", async () => {
        const pickers = pendingPickers();
        const diagram = await mount([stopper("selection.changed")], {
            colorPicker: pickers.provider,
        });
        diagram.client.import(story("before"));
        const actor = elementOf<Shape>(diagram, "first_actor");
        const selection = diagram.services.get<Selection>("selection");
        selection.select(actor);
        const entry = diagram.services
            .get<ContextPad>("contextPad")
            .getEntries(actor)["colorChange"];
        (entry!.action as any).click({ clientX: 420, clientY: 180 }, actor);
        expect(pickers.disposed()).toBe(0);

        selection.select(elementOf<Shape>(diagram, "first_invoice"));

        expect(pickers.disposed()).toBe(1);
        expect(reportsOf(reported, "selection.changed")).toHaveLength(1);
    });

    it("element.marker.update: the handles of an activity drawn after a multi-selection show it as selected", async () => {
        const diagram = await mount([stopper("element.marker.update")]);
        diagram.client.import(story("before"));
        const activity = elementOf<Connection>(diagram, "first_writes");
        diagram.services
            .get<Selection>("selection")
            .select([elementOf<Shape>(diagram, "first_actor"), activity]);

        const handles = diagram.services
            .get<BendpointHandles>("bendpoints")
            .addHandles(activity);

        expect(handles.classList.contains("selected")).toBe(true);
        expect(reportsOf(reported, "element.marker.update")).toHaveLength(1);
    });

    it("element.updateId: the handles of an activity follow its new id", async () => {
        const diagram = await mount([stopper("element.updateId")]);
        diagram.client.import(story("before"));
        const activity = elementOf<Connection>(diagram, "first_writes");
        const bendpoints = diagram.services.get<BendpointHandles>("bendpoints");
        const handles = bendpoints.addHandles(activity);

        diagram.services
            .get<ElementRegistry>("elementRegistry")
            .updateId(activity, "renamed_writes");

        expect(bendpoints.getBendpointsContainer(activity)).toBe(handles);
        expect(handles.getAttribute("data-element-id")).toBe("renamed_writes");
        expect(reportsOf(reported, "element.updateId")).toHaveLength(1);
    });

    it("directEditing.deactivate: the label editor lets go of the element it edited", async () => {
        const diagram = await mount([stopper("directEditing.deactivate")]);
        diagram.client.import(story("before"));
        const directEditing = diagram.services.get<{
            activate(element: CanvasElement): unknown;
            cancel(): void;
        }>("directEditing");
        const provider = diagram.services.get<{
            editedElement: unknown;
            openedWith: unknown;
        }>("domainStoryLabelEditingProvider");
        directEditing.activate(elementOf<Shape>(diagram, "first_actor"));
        expect(provider.editedElement).toBeDefined();

        directEditing.cancel();

        expect(provider.editedElement).toBeUndefined();
        expect(provider.openedWith).toBeUndefined();
        expect(reportsOf(reported, "directEditing.deactivate")).toHaveLength(1);
    });

    describe("a placement from the palette", () => {
        async function placeAnActor(diagram: TestDiagram): Promise<void> {
            const entry = diagram.container.querySelector(
                '.djs-palette [data-action^="domainStory-actor"]',
            )!;
            const pointer = clickOn(entry);
            pointer.moveTo(
                canvasPoint(diagram, { x: 300, y: 450 }),
                emptyCanvas(diagram),
            );
            pointer.release();
            await diagram.events.flush();
        }

        it("places an actor when nothing stops create.end", async () => {
            const diagram = await mount([], { initialIconSet: starterIcons });

            await placeAnActor(diagram);

            expect(elementIds(diagram)).toHaveLength(1);
        });

        it("create.end returning false, which stays allowed: the placement is rejected and nothing is reported", async () => {
            const diagram = await mount(
                [stopper("create.end", ABOVE_EVERY_LISTENER, () => false)],
                { initialIconSet: starterIcons },
            );

            await placeAnActor(diagram);

            expect(elementIds(diagram)).toEqual([]);
            expect(reported).not.toHaveBeenCalled();
        });
    });
});
