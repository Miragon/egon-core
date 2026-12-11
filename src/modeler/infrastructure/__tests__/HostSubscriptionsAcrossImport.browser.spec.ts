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
import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";

/**
 * A host subscribes once, and its callbacks follow the story it sees across
 * every import (ADR API-2): they hear the live session after the import,
 * once per event, whether the import was applied in place (ADR ARC-8) or
 * took the swap (ADR ARC-6). The adapter is the subject, because a
 * duplicated or lost subscription shows in its callbacks before any host
 * service could hide it.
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

const COMMITS: readonly [
    string,
    (adapter: DiagramJsModelerAdapter) => void,
    "same" | "replaced",
][] = [
    ["applied in place", () => {}, "same"],
    [
        "that takes the swap",
        (adapter) =>
            swapOnNextImport(
                adapter.getDiagram().get<CommandStack>("commandStack"),
            ),
        "replaced",
    ],
];

describe.each(COMMITS)(
    "host subscriptions across an import %s",
    (_commit, prepareCommit, canvasAfter) => {
        let container: HTMLElement | undefined;
        let adapter: DiagramJsModelerAdapter | undefined;

        afterEach(() => {
            adapter?.destroy();
            container?.remove();
            adapter = undefined;
            container = undefined;
        });

        function mount(): DiagramJsModelerAdapter {
            container = document.createElement("div");
            container.style.width = "800px";
            container.style.height = "600px";
            document.body.appendChild(container);
            adapter = new DiagramJsModelerAdapter(container, "800px", "600px", [
                { [HOST_EVENT_DEBOUNCE_CONFIG]: ["value", { debounceMs: 0 }] },
            ]);
            adapter.import(story("before", "first"));
            return adapter;
        }

        /**
         * Imports, and lets every delivery the import itself armed run.
         * `beforeImport` runs once the commit is prepared, whose command
         * would close a color-picker request opened before it.
         */
        async function importAfter(
            subject: DiagramJsModelerAdapter,
            beforeImport: () => void = () => {},
        ) {
            const svg = canvasElement(container!);
            prepareCommit(subject);
            beforeImport();
            subject.import(story("after", "second"));
            await flush();
            expect(canvasElement(container!) === svg).toBe(
                canvasAfter === "same",
            );
        }

        function requestColorFor(
            subject: DiagramJsModelerAdapter,
            id: string,
        ): void {
            const diagram = subject.getDiagram();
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
            subject.onViewportChanged(viewportChanged);
            await importAfter(subject);
            viewportChanged.mockClear();

            subject.setViewport({ x: 10, y: 20, width: 400, height: 300 });
            await flush();
            subject.setViewport({ x: 30, y: 40, width: 400, height: 300 });
            await flush();

            expect(viewportChanged.mock.calls).toEqual([
                [{ x: 10, y: 20, width: 400, height: 300 }],
                [{ x: 30, y: 40, width: 400, height: 300 }],
            ]);
        });

        it("delivers colorPicker.requested for an element of the imported story, once", async () => {
            const subject = mount();
            const requested = vi.fn();
            subject.onColorPickerRequested(requested);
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
            subject.onColorPickerRequested(requested);
            subject.onColorPickerClosed(closed);
            await importAfter(subject);
            requestColorFor(subject, "second_actor");
            const { requestId } = requested.mock.calls[0]![0] as {
                requestId: string;
            };

            expect(subject.cancelColorPicker(requestId)).toBe(true);

            expect(closed.mock.calls).toEqual([[{ requestId }]]);
        });

        // The request belongs to the story before, so its close reaches the
        // host only while the host still listens to that session (ADR ARC-6).
        it("closes the host's color picker for a request of the story before, once", async () => {
            const subject = mount();
            const requested = vi.fn();
            const closed = vi.fn();
            subject.onColorPickerRequested(requested);
            subject.onColorPickerClosed(closed);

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
            subject.onViewportChanged(viewportChanged);
            subject.onColorPickerRequested(requested);
            subject.onColorPickerClosed(closed);
            await importAfter(subject);
            viewportChanged.mockClear();
            subject.offViewportChanged(viewportChanged);
            subject.offColorPickerRequested(requested);
            subject.offColorPickerClosed(closed);

            subject.setViewport({ x: 10, y: 20, width: 400, height: 300 });
            requestColorFor(subject, "second_actor");
            subject
                .getDiagram()
                .get<ColorPickerCoordinator>(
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
