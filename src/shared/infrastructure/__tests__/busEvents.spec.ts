import { describe, expect, it } from "vitest";

import { STOPPABLE_EVENTS, isCompletingEvent } from "../busEvents";

/** Unit tier (ADR TST-2): the catalogue is a pure classification of names. */
describe("isCompletingEvent", () => {
    it.each([
        "diagram.clear",
        "diagram.destroy",
        "elements.changed",
        "element.changed",
        "shape.changed",
        "connection.changed",
        "root.changed",
        "shape.added",
        "shape.remove",
        "shape.removed",
        "connection.added",
        "connection.remove",
        "connection.removed",
        "element.marker.update",
        "element.updateId",
        "commandStack.changed",
        "canvas.viewbox.changed",
        "canvas.resized",
        "selection.changed",
        "drag.ended",
        "drag.canceled",
        "drag.cleanup",
        "hand.move.cleanup",
        "bendpoint.move.cleanup",
        "directEditing.activate",
        "directEditing.complete",
        "directEditing.cancel",
        "directEditing.deactivate",
        "contextPad.close",
        "import.render.start",
        "import.done",
    ])("%s is completing", (name) => {
        expect(isCompletingEvent(name)).toBe(true);
    });

    it.each([
        "preExecute",
        "preExecuted",
        "execute",
        "executed",
        "postExecute",
        "postExecuted",
        "revert",
        "reverted",
    ])("the command hook %s is completing, generic and per command", (hook) => {
        expect(isCompletingEvent(`commandStack.${hook}`)).toBe(true);
        expect(isCompletingEvent(`commandStack.shape.create.${hook}`)).toBe(
            true,
        );
    });

    it("commandStack.elements.move.postExecuted is completing", () => {
        expect(
            isCompletingEvent("commandStack.elements.move.postExecuted"),
        ).toBe(true);
    });

    it("commandStack.shape.create.canExecute is stoppable", () => {
        expect(isCompletingEvent("commandStack.shape.create.canExecute")).toBe(
            false,
        );
    });

    it("commandStack.canExecute is stoppable", () => {
        expect(isCompletingEvent("commandStack.canExecute")).toBe(false);
    });

    it("a hook name outside the command stack is stoppable", () => {
        expect(isCompletingEvent("shape.execute")).toBe(false);
    });

    it("dst.anything is completing", () => {
        expect(isCompletingEvent("dst.anything")).toBe(true);
    });

    it("a name that only contains dst. is stoppable", () => {
        expect(isCompletingEvent("my.dst.event")).toBe(false);
    });

    it("error is stoppable", () => {
        expect(isCompletingEvent("error")).toBe(false);
    });

    it("drag.move is stoppable", () => {
        expect(isCompletingEvent("drag.move")).toBe(false);
    });

    it.each([
        "drag.init",
        "drag.start",
        "drag.hover",
        "drag.out",
        "drag.end",
        "create.end",
        "copyPaste.copyElement",
        "copyPaste.pasteElements",
        "element.mousedown",
        "element.dblclick",
        "element.hover",
        "element.out",
        "element.mousemove",
        "directEditing.resize",
        "canvas.viewbox.changing",
        "activityPopup.open.allowed",
        "bendpoint.move.start",
        "bendpoint.move.move",
        "bendpoint.move.end",
        "bendpoint.move.cancel",
        "hand.move.init",
        "hand.move.move",
        "render.shape",
        "import.parse.start",
        "diagram.init",
        "",
    ])("%j is stoppable", (name) => {
        expect(isCompletingEvent(name)).toBe(false);
    });
});

describe("STOPPABLE_EVENTS", () => {
    it.each(STOPPABLE_EVENTS)(
        "%s, which the core listens to or asks with, stays stoppable on the bus",
        (name) => {
            expect(isCompletingEvent(name)).toBe(false);
        },
    );
});
