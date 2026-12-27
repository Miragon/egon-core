import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import { swapOnNextImport } from "../../../__tests__/helpers/swapOnNextImport";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../../shared/infrastructure/debounce";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ColorPickerCoordinator } from "../color-picker/ColorPickerCoordinator";
import type { ColorPickerProvider } from "../../service/ColorPickerProvider";
import { EditorEngine } from "../EditorEngine";

/**
 * A host subscribes once, and its callbacks follow the story it sees across
 * every import (ADR API-2): they hear the live session after the import,
 * once per event, whether the import was applied in place (ADR ARC-8) or
 * took the swap (ADR ARC-6). The engine's modeler port is the subject,
 * because a duplicated or lost subscription shows in its callbacks before
 * any host service could hide it.
 *
 * Browser tier (ADR TST-2): every case imports into a real canvas.
 */

function story(title: string, prefix: string): DomainStoryDocument {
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

/** Every debounced host callback armed so far has been delivered. */
function flush(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

function canvasElement(container: HTMLElement): SVGSVGElement {
    return container.querySelector<SVGSVGElement>(".djs-container > svg")!;
}

/** Keeps a request open, so each case decides how it closes. */
const pickingNothing: ColorPickerProvider = () => ({
    result: new Promise(() => {}),
    dispose: () => {},
});

const COMMITS: readonly [
    string,
    (engine: EditorEngine) => void,
    "same" | "replaced",
][] = [
    ["applied in place", () => {}, "same"],
    [
        "that takes the swap",
        (engine) =>
            swapOnNextImport(
                engine.liveSession().diagram.get<CommandStack>("commandStack"),
            ),
        "replaced",
    ],
];

describe.each(COMMITS)(
    "host subscriptions across an import %s",
    (_commit, prepareCommit, canvasAfter) => {
        let container: HTMLElement | undefined;
        let engine: EditorEngine | undefined;

        afterEach(() => {
            engine?.destroy();
            container?.remove();
            engine = undefined;
            container = undefined;
        });

        function mount(): EditorEngine {
            container = document.createElement("div");
            container.style.width = "800px";
            container.style.height = "600px";
            document.body.appendChild(container);
            engine = new EditorEngine(container, {
                additionalModules: [
                    {
                        [HOST_EVENT_DEBOUNCE_CONFIG]: [
                            "value",
                            { debounceMs: 0 },
                        ],
                    },
                ],
                colorPicker: pickingNothing,
            });
            engine.modeler.import(story("before", "first"));
            return engine;
        }

        /**
         * Imports, and lets every delivery the import itself armed run.
         * `beforeImport` runs once the commit is prepared, whose command
         * would close a color-picker request opened before it.
         */
        async function importAfter(
            subject: EditorEngine,
            beforeImport: () => void = () => {},
        ) {
            const svg = canvasElement(container!);
            prepareCommit(subject);
            beforeImport();
            subject.modeler.import(story("after", "second"));
            await flush();
            expect(canvasElement(container!) === svg).toBe(
                canvasAfter === "same",
            );
        }

        function requestColorFor(subject: EditorEngine, id: string): void {
            const diagram = subject.liveSession().diagram;
            const element = diagram
                .get<ElementRegistry>("elementRegistry")
                .get(id) as Shape;
            diagram.get<Selection>("selection").select(element);
            const requested = diagram
                .get<ColorPickerCoordinator>(
                    "domainStoryColorPickerCoordinator",
                )
                .request(element);
            expect(requested).toBe(true);
        }

        it("delivers viewport.changed from the live session, once per change", async () => {
            const subject = mount();
            const viewportChanged = vi.fn();
            subject.modeler.onViewportChanged(viewportChanged);
            await importAfter(subject);
            viewportChanged.mockClear();

            subject.modeler.setViewport({
                x: 10,
                y: 20,
                width: 400,
                height: 300,
            });
            await flush();
            subject.modeler.setViewport({
                x: 30,
                y: 40,
                width: 400,
                height: 300,
            });
            await flush();

            expect(viewportChanged.mock.calls).toEqual([
                [{ x: 10, y: 20, width: 400, height: 300 }],
                [{ x: 30, y: 40, width: 400, height: 300 }],
            ]);
        });

        it("delivers colorPicker.requested for an element of the imported story, once", async () => {
            const subject = mount();
            const requested = vi.fn();
            subject.modeler.onColorPickerRequested(requested);
            await importAfter(subject);

            requestColorFor(subject, "second_actor");

            expect(requested).toHaveBeenCalledTimes(1);
            expect(requested.mock.calls[0]![0]).toMatchObject({
                elementIds: ["second_actor"],
            });
        });

        it("delivers colorPicker.closed for a request the host cancels after the import, once", async () => {
            const subject = mount();
            const requested = vi.fn();
            const closed = vi.fn();
            subject.modeler.onColorPickerRequested(requested);
            subject.modeler.onColorPickerClosed(closed);
            await importAfter(subject);
            requestColorFor(subject, "second_actor");
            const { requestId } = requested.mock.calls[0]![0] as {
                requestId: string;
            };

            expect(subject.modeler.cancelColorPicker(requestId)).toBe(true);

            expect(closed.mock.calls).toEqual([[{ requestId }]]);
        });

        // The request belongs to the story before, so its close reaches the
        // host only while the host still listens to that session (ADR ARC-6).
        it("closes the host's color picker for a request of the story before, once", async () => {
            const subject = mount();
            const requested = vi.fn();
            const closed = vi.fn();
            subject.modeler.onColorPickerRequested(requested);
            subject.modeler.onColorPickerClosed(closed);

            await importAfter(subject, () =>
                requestColorFor(subject, "first_actor"),
            );

            const { requestId } = requested.mock.calls[0]![0] as {
                requestId: string;
            };
            expect(closed.mock.calls).toEqual([[{ requestId }]]);
        });

        it("delivers nothing to callbacks the host took back after the import", async () => {
            const subject = mount();
            const viewportChanged = vi.fn();
            const requested = vi.fn();
            const closed = vi.fn();
            subject.modeler.onViewportChanged(viewportChanged);
            subject.modeler.onColorPickerRequested(requested);
            subject.modeler.onColorPickerClosed(closed);
            await importAfter(subject);
            viewportChanged.mockClear();
            subject.modeler.offViewportChanged(viewportChanged);
            subject.modeler.offColorPickerRequested(requested);
            subject.modeler.offColorPickerClosed(closed);

            subject.modeler.setViewport({
                x: 10,
                y: 20,
                width: 400,
                height: 300,
            });
            requestColorFor(subject, "second_actor");
            subject
                .liveSession()
                .diagram.get<ColorPickerCoordinator>(
                    "domainStoryColorPickerCoordinator",
                )
                .cancelActive();
            await flush();

            expect(viewportChanged).not.toHaveBeenCalled();
            expect(requested).not.toHaveBeenCalled();
            expect(closed).not.toHaveBeenCalled();
        });
    },
);
