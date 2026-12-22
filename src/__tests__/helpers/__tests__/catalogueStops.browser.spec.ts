import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";

import { aStory } from "../../builders/aStory";

import { createTestDiagram, type TestDiagram } from "../createTestDiagram";
import { takeCatalogueStopsOutsideSpecs } from "../catalogueStops";

/**
 * The browser project's guard fails every spec in which a listener that no
 * spec registered, of diagram-js or of the core, stops an event the core
 * relies on (ADR ARC-10). Browser tier (ADR TST-2): the guard watches the
 * real diagram-js event bus of a real client.
 */

/** Registers from a module of its own, the way a diagram-js module does. */
async function moduleOutsideTheSpecs(source: string): Promise<{
    stopper: (eventBus: EventBus) => void;
}> {
    const url = URL.createObjectURL(
        new Blob([source], { type: "text/javascript" }),
    );
    try {
        return await import(/* @vite-ignore */ url);
    } finally {
        URL.revokeObjectURL(url);
    }
}

interface BusEvent {
    stopPropagation(): void;
}

function asModule(init: (eventBus: EventBus) => void): ModuleDeclaration {
    const named = (eventBus: EventBus) => init(eventBus);
    named.$inject = ["eventBus"];
    return { __init__: [named] };
}

describe("the guard against a stop of an event the core relies on", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        takeCatalogueStopsOutsideSpecs();
    });

    it.each([
        [
            "returns a value",
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, () => true); }",
            "elements.changed",
            { elements: [] },
            "returned a value",
        ],
        [
            "calls stopPropagation()",
            "export function stopper(eventBus) { eventBus.on('commandStack.changed', 2000, (event) => { event.stopPropagation(); }); }",
            "commandStack.changed",
            { trigger: "execute" },
            "stopped the propagation",
        ],
        [
            "calls preventDefault()",
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, (event) => { event.preventDefault(); }); }",
            "elements.changed",
            { elements: [] },
            "prevented the default",
        ],
        [
            "sets cancelBubble itself",
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, (event) => { event.cancelBubble = true; }); }",
            "elements.changed",
            { elements: [] },
            "stopped the propagation",
        ],
        [
            "sets defaultPrevented itself",
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, (event) => { event.defaultPrevented = true; }); }",
            "elements.changed",
            { elements: [] },
            "prevented the default",
        ],
    ])(
        "hears a listener no spec registered that %s",
        async (_, source, event, payload, heard) => {
            vi.stubGlobal("reportError", () => {});
            const { stopper } = await moduleOutsideTheSpecs(source);
            diagram = await createTestDiagram({}, [asModule(stopper)]);
            diagram.services.get<EventBus>("eventBus").fire(event, payload);

            const stops = takeCatalogueStopsOutsideSpecs();

            expect(stops).toHaveLength(1);
            expect(stops[0]).toContain(event);
            expect(stops[0]).toContain(`a listener ${heard} on ${event}`);
        },
    );

    it("hears a stop by a listener that throws after it", async () => {
        vi.stubGlobal("reportError", () => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { stopper } = await moduleOutsideTheSpecs(
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, (event) => { event.stopPropagation(); throw new Error('after the stop'); }); }",
        );
        diagram = await createTestDiagram({}, [asModule(stopper)]);
        const eventBus = diagram.services.get<EventBus>("eventBus");

        expect(() =>
            eventBus.fire("elements.changed", { elements: [] }),
        ).toThrow("after the stop");
        expect(takeCatalogueStopsOutsideSpecs()).toHaveLength(1);
    });

    it("hears a stop beside a spec's own stop of the same event", async () => {
        vi.stubGlobal("reportError", () => {});
        const { stopper } = await moduleOutsideTheSpecs(
            "export function stopper(eventBus) { eventBus.on('elements.changed', 2000, () => false); }",
        );
        diagram = await createTestDiagram({}, [
            asModule((eventBus) =>
                eventBus.on("elements.changed", 3000, () => false),
            ),
            asModule(stopper),
        ]);
        diagram.services
            .get<EventBus>("eventBus")
            .fire("elements.changed", { elements: [] });

        expect(takeCatalogueStopsOutsideSpecs()).toHaveLength(1);
    });

    it("leaves a stop to the spec when a listener fires the event again under its own name", async () => {
        vi.stubGlobal("reportError", () => {});
        const { stopper } = await moduleOutsideTheSpecs(
            "export function stopper(eventBus) { let again = true; eventBus.on('elements.changed', 3000, (event) => { if (again) { again = false; eventBus.fire('elements.changed', event); } }); }",
        );
        diagram = await createTestDiagram({}, [
            asModule(stopper),
            asModule((eventBus) =>
                eventBus.on("elements.changed", 2000, (event: BusEvent) =>
                    event.stopPropagation(),
                ),
            ),
        ]);
        diagram.services
            .get<EventBus>("eventBus")
            .fire("elements.changed", { elements: [] });

        expect(takeCatalogueStopsOutsideSpecs()).toEqual([]);
    });

    it("leaves a stop to the spec that registered the listener itself", async () => {
        vi.stubGlobal("reportError", () => {});
        diagram = await createTestDiagram({}, [
            asModule((eventBus) =>
                eventBus.on("elements.changed", 2000, () => true),
            ),
        ]);
        diagram.services
            .get<EventBus>("eventBus")
            .fire("elements.changed", { elements: [] });

        expect(takeCatalogueStopsOutsideSpecs()).toEqual([]);
    });

    it("leaves a stop to the spec when diagram-js fires the event again under another name", async () => {
        vi.stubGlobal("reportError", () => {});
        diagram = await createTestDiagram({}, [
            asModule((eventBus) =>
                eventBus.on("shape.changed", 2000, (event: BusEvent) =>
                    event.stopPropagation(),
                ),
            ),
        ]);
        diagram.client.import(
            aStory()
                .actor("alice", { label: "Alice", at: { x: 200, y: 200 } })
                .toDocument({}),
        );
        const alice = diagram.services
            .get<ElementRegistry>("elementRegistry")
            .get("alice");

        // diagram-js's ChangeSupport fires element.changed's event object
        // again as shape.changed, where the spec's listener stops it.
        diagram.services
            .get<EventBus>("eventBus")
            .fire("element.changed", { element: alice });

        expect(takeCatalogueStopsOutsideSpecs()).toEqual([]);
    });

    it("leaves a stop of an event the core does not rely on alone", async () => {
        const { stopper } = await moduleOutsideTheSpecs(
            "export function stopper(eventBus) { eventBus.on('element.hover', 2000, () => true); }",
        );
        diagram = await createTestDiagram({}, [asModule(stopper)]);
        diagram.services.get<EventBus>("eventBus").fire("element.hover", {});

        expect(takeCatalogueStopsOutsideSpecs()).toEqual([]);
    });
});
