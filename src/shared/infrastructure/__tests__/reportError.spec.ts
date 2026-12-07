import { afterEach, describe, expect, it, vi } from "vitest";

import { reportToConsoleOnly } from "../reportError";

type WithReportError = typeof globalThis & {
    reportError?: (value: unknown) => void;
};

describe("reportToConsoleOnly", () => {
    const original = (globalThis as WithReportError).reportError;

    afterEach(() => {
        (globalThis as WithReportError).reportError = original;
        vi.restoreAllMocks();
    });

    it("logs the error to the console and never hands it to the window's reporter", () => {
        const windowReports: unknown[] = [];
        (globalThis as WithReportError).reportError = (value) =>
            windowReports.push(value);
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        const failure = new Error("the canvas could not be removed");

        reportToConsoleOnly(failure);

        expect(logged).toHaveBeenCalledWith(failure);
        expect(windowReports).toEqual([]);
    });

    it("throws nothing when the host replaced the console with one that throws", () => {
        vi.spyOn(console, "error").mockImplementation(() => {
            throw new Error("console unavailable");
        });

        expect(() => reportToConsoleOnly(new Error("lost"))).not.toThrow();
    });
});
