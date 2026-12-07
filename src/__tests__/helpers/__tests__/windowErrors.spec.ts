import { describe, expect, it } from "vitest";

import { windowErrors } from "../windowErrors";

describe("windowErrors", () => {
    it("records an error that reaches the window and keeps it from the browser's log", () => {
        const recorded = windowErrors();
        const event = new ErrorEvent("error", {
            error: new Error("escaped"),
            cancelable: true,
        });

        window.dispatchEvent(event);
        recorded.stop();

        expect(recorded.errors).toEqual(["Error: escaped"]);
        expect(event.defaultPrevented).toBe(true);
    });

    it("records nothing once stopped", () => {
        const recorded = windowErrors();
        recorded.stop();

        window.dispatchEvent(new ErrorEvent("error", { message: "later" }));

        expect(recorded.errors).toEqual([]);
    });
});
