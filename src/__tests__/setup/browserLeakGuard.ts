import { afterEach } from "vitest";

import { takeLeakedEditorNodes } from "../helpers/leakedEditorNodes";

// Leaked canvases slow the browser tier instead of failing it (ADR TST-2), so
// a spec whose editor outlives its own afterEach fails here.
afterEach(() => {
    const leaked = takeLeakedEditorNodes(document);
    if (leaked.length > 0) {
        throw new Error(
            `The spec left ${leaked.length} editor node(s) in the document; ` +
                `call cleanup() in afterEach: ${leaked.join(", ")}`,
        );
    }
});
