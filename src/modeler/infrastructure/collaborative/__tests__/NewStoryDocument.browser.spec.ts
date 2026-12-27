import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import { aRefusal } from "../../../../__tests__/helpers/aRefusal";
import { createCollaborativeModeler } from "../createCollaborativeModeler";
import { newStoryDocumentText } from "../../../../document";
import { formatStoryDocumentText } from "../../../../story/domain/storyDocumentText";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * A host writes the text of a new story document into a file and imports it:
 * the first export returns it unchanged, so the host does not show the new
 * file as changed (ADR API-6).
 *
 * Browser tier: the icons pass the real sanitizer and the import runs in a
 * real editor session (ADR TST-2).
 */
describe("the text of a new story document through both facades", () => {
    const cleanups: (() => void)[] = [];

    afterEach(() => {
        cleanups.splice(0).forEach((cleanup) => cleanup());
    });

    function mountClient(): CollaborativeModeler {
        const modeler = createCollaborativeModeler();
        const host = attachedHost();
        cleanups.push(() => {
            modeler.destroy();
            host.parentElement?.remove();
        });
        modeler.attachTo(host);
        return modeler;
    }

    async function mountEgonClient(): Promise<TestDiagram> {
        const diagram = await createTestDiagram();
        cleanups.push(() => diagram.cleanup());
        return diagram;
    }

    const TEXTS: readonly (readonly [string, string])[] = [
        ["without a title", newStoryDocumentText()],
        ["with a title", newStoryDocumentText("Buying a cinema ticket")],
        [
            "with quotes, non-ASCII letters and a line break in the title",
            newStoryDocumentText('Der "schnelle" Käufer 🎬\nTeil 2'),
        ],
        [
            "with the icon set of an exported story document",
            newStoryDocumentText(
                "Invoicing",
                (JSON.parse(buyingACinemaTicket) as DomainStoryDocument)
                    .iconSet,
            ),
        ],
        [
            "with an icon set without icons",
            newStoryDocumentText("Sketch", { name: "Empty" }),
        ],
    ];

    it.each(TEXTS)(
        "the collaborative client exports the text %s unchanged",
        async (_what, text) => {
            const modeler = mountClient();

            const { warnings } = await modeler.importText(text);

            expect(warnings).toEqual([]);
            expect(modeler.exportText()).toBe(text);
        },
    );

    it.each(TEXTS)(
        "EgonClient exports the story document %s unchanged",
        async (_what, text) => {
            const { client } = await mountEgonClient();

            client.import(JSON.parse(text));

            const exported = client.export();
            expect(exported).toEqual(JSON.parse(text));
            expect(formatStoryDocumentText(exported)).toBe(text);
        },
    );

    // A blank text is what a writer that truncates a file first leaves for a
    // moment, so reading it as a story would empty the canvas (ADR DOC-2).
    it.each(["", " \n\t"])(
        "the collaborative client rejects the blank text %j and keeps the story shown",
        async (blank) => {
            const modeler = mountClient();
            const shown = newStoryDocumentText("Kept");
            await modeler.importText(shown);

            await expect(modeler.importText(blank)).rejects.toThrow(
                aRefusal("The text is not a story document: it is not JSON"),
            );
            expect(modeler.exportText()).toBe(shown);
        },
    );
});
