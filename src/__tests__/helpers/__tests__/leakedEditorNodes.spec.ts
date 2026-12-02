import { afterEach, describe, expect, it } from "vitest";

import { takeLeakedEditorNodes } from "../leakedEditorNodes";

/**
 * The browser setup file fails a spec whose editor outlives it. Unit tier:
 * finding nodes needs a DOM but no canvas.
 */
describe("takeLeakedEditorNodes", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("finds nothing in a clean document", () => {
        document.body.append(document.createElement("div"));

        expect(takeLeakedEditorNodes(document)).toEqual([]);
    });

    it("reports a leftover canvas container and an icon stylesheet", () => {
        const host = document.createElement("div");
        const canvas = document.createElement("div");
        canvas.className = "djs-container";
        const style = document.createElement("style");
        style.setAttribute("data-egon-icons-css", "");
        host.append(style, canvas);
        document.body.append(host);

        expect(takeLeakedEditorNodes(document)).toEqual([
            "<style data-egon-icons-css>",
            "<div class=djs-container>",
        ]);
    });

    it("removes what it reports, so one leak does not fail every later spec", () => {
        const canvas = document.createElement("div");
        canvas.className = "djs-container";
        document.body.append(canvas);

        takeLeakedEditorNodes(document);

        expect(canvas.isConnected).toBe(false);
        expect(takeLeakedEditorNodes(document)).toEqual([]);
    });
});
