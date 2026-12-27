import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import { REFUSED_STORY_DOCUMENT_TEXTS } from "../../../../__tests__/fixtures/refusedStoryDocumentTexts";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    checkStoryDocumentText,
    newStoryDocumentText,
    StoryDocumentRefusal,
} from "../../../../document";
import { createCollaborativeModeler } from "../createCollaborativeModeler";
import { INVALID_TEXTS } from "./fixtures/mergeFixtures";

/**
 * The check without a canvas and the import on one never disagree
 * (ADR DOC-2), so a host that shows the refusal of the check shows why the
 * import would fail.
 *
 * Browser tier: the import runs in a real editor session (ADR TST-2).
 */

const REFUSED_TEXTS: readonly string[] = [
    ...REFUSED_STORY_DOCUMENT_TEXTS.map(({ text }) => text),
    ...INVALID_TEXTS,
];

function whatHostsRead(error: unknown): unknown {
    expect(error).toBeInstanceOf(StoryDocumentRefusal);
    const { name, reason, path, message } = error as StoryDocumentRefusal;
    return { name, reason, path, message };
}

describe("the refusal of a story document text", () => {
    let modeler: CollaborativeModeler | undefined;
    let host: HTMLElement | undefined;
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        modeler?.destroy();
        host?.parentElement?.remove();
        diagram?.cleanup();
        modeler = host = diagram = undefined;
    });

    it("importText rejects every refused text with what the check returns, and keeps the story", async () => {
        modeler = createCollaborativeModeler();
        host = attachedHost();
        modeler.attachTo(host);
        const shown = newStoryDocumentText("Kept");
        await modeler.importText(shown);

        for (const text of REFUSED_TEXTS) {
            const rejection = await modeler.importText(text).then(
                () => `imported ${text.slice(0, 200)}`,
                (error: unknown) => error,
            );
            expect(whatHostsRead(rejection)).toEqual(
                whatHostsRead(checkStoryDocumentText(text)),
            );
        }
        expect(modeler.exportText()).toBe(shown);
    });

    it("importText takes an icon with empty artwork, in which the check finds nothing", async () => {
        const text = newStoryDocumentText("Sketch", {
            name: "Office",
            actors: { Clerk: "" },
        });
        modeler = createCollaborativeModeler();
        host = attachedHost();
        modeler.attachTo(host);

        expect(checkStoryDocumentText(text)).toBeUndefined();
        await modeler.importText(text);

        const { iconSet } = JSON.parse(modeler.exportText());
        expect(iconSet.name).toBe("Office");
        expect(Object.keys(iconSet.actors)).toEqual(["Clerk"]);
    });

    it("EgonClient.import() throws the same for every refused text that is JSON", async () => {
        diagram = await createTestDiagram();
        const { client } = diagram;
        const refusals = REFUSED_TEXTS.map((text) => ({
            text,
            refusal: checkStoryDocumentText(text),
        })).filter(
            ({ refusal }) => refusal?.message.endsWith("is not JSON") === false,
        );
        expect(refusals.length).toBeGreaterThan(40);

        for (const { text, refusal } of refusals) {
            let thrown: unknown;
            try {
                client.import(JSON.parse(text));
            } catch (error) {
                thrown = error;
            }
            expect(whatHostsRead(thrown)).toEqual(whatHostsRead(refusal));
        }
    });
});
