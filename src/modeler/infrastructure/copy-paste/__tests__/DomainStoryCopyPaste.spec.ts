import { beforeEach, describe, expect, it } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";

import { DomainStoryCopyPaste } from "../DomainStoryCopyPaste";
import type { IconDictionaryService } from "../../../../iconSet/service";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * A pasted element must carry its `type` before anything paints it (ADR ARC-4).
 * Synthetic events on a real `EventBus`: the two listeners under test are the
 * whole mechanism and neither needs a canvas.
 */
/** The icons of a story that draws every icon with its artwork. */
const everyIconHasArtwork = {
    hasArtwork: () => true,
} as unknown as IconDictionaryService;

describe("DomainStoryCopyPaste", () => {
    let eventBus: EventBus;

    beforeEach(() => {
        eventBus = new EventBus();
        new DomainStoryCopyPaste(eventBus, everyIconHasArtwork);
    });

    /** Drives copy then paste for one element, and hands back its descriptor. */
    function copyThenPaste(element: {
        type: string;
        businessObject: Record<string, unknown>;
    }): any {
        const descriptor: any = {};
        eventBus.fire("copyPaste.copyElement", { descriptor, element });
        eventBus.fire("copyPaste.pasteElements", {});
        eventBus.fire("copyPaste.pasteElement", { cache: {}, descriptor });
        return descriptor;
    }

    it("carries the copied type onto the pasted business object", () => {
        const type = ElementType.ACTOR + "Person";

        const descriptor = copyThenPaste({
            type,
            businessObject: { id: "shape_1", type, name: "Alice" },
        });

        expect(descriptor.businessObject.type).toBe(type);
        expect(descriptor.businessObject.name).toBe("Alice");
    });

    it("carries an activity's type, the case the renderer used to patch", () => {
        const descriptor = copyThenPaste({
            type: ElementType.ACTIVITY,
            businessObject: { id: "connection_1", type: ElementType.ACTIVITY },
        });

        expect(descriptor.businessObject.type).toBe(ElementType.ACTIVITY);
    });

    describe("the listeners after it on copyPaste.copyElement", () => {
        function laterListenerRuns(descriptor: Record<string, unknown>) {
            let ran = false;
            eventBus.on("copyPaste.copyElement", 500, () => {
                ran = true;
            });
            eventBus.fire("copyPaste.copyElement", {
                descriptor,
                element: { type: ElementType.ACTOR + "Person" },
            });
            return ran;
        }

        it("never see an external label: its target carries it", () => {
            expect(laterListenerRuns({ labelTarget: "shape_1" })).toBe(false);
        });

        it("see every element that is no label", () => {
            expect(laterListenerRuns({})).toBe(true);
        });
    });

    it("copies type, label and color, and nothing else", () => {
        // A pasted element is new and must not inherit id, number or geometry.
        const type = ElementType.ACTIVITY;

        const descriptor = copyThenPaste({
            type,
            businessObject: {
                id: "connection_1",
                type,
                number: 7,
                name: "orders",
                pickedColor: "#ff0000",
            },
        });

        expect(Object.keys(descriptor.businessObject).sort()).toEqual([
            "name",
            "pickedColor",
            "type",
        ]);
    });

    it("leaves no copy bookkeeping on the descriptor the shape is made from", () => {
        const type = ElementType.ACTIVITY;

        const descriptor = copyThenPaste({
            type,
            businessObject: { id: "connection_1", type, name: "orders" },
        });

        expect(Object.keys(descriptor).sort()).toEqual([
            "businessObject",
            "type",
        ]);
    });
});
