import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import { mergeDomainStoryText } from "../mergeDomainStoryText";
import {
    CONFLICTING_MERGES,
    DISJOINT_MERGES,
    MERGE_BASE,
} from "./fixtures/mergeFixtures";

/**
 * Browser tier: each import draws the story on a real canvas (ADR TST-2).
 * Law M2 of the collaborative-modeler contract asks for a merged text the
 * modeler imports; ADR DOC-7 asks for more: no import repair, so the import
 * reports no warning and the export returns the merged bytes.
 */

const mounted: { modeler: CollaborativeModeler; host: HTMLElement }[] = [];

function mountClient(): CollaborativeModeler {
    const modeler = createCollaborativeModeler();
    const host = attachedHost();
    modeler.attachTo(host);
    mounted.push({ modeler, host });
    return modeler;
}

afterEach(() => {
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

const EVERY_FIXTURE_TEXT: readonly (readonly [string, string])[] = [
    ["the base", MERGE_BASE],
    ...CONFLICTING_MERGES.flatMap(({ name, base }) =>
        base === undefined ? [] : [[`${name} (base)`, base] as const],
    ),
    ...[...DISJOINT_MERGES, ...CONFLICTING_MERGES].flatMap(
        ({ name, external, draft }) =>
            [
                [`${name} (external)`, external],
                [`${name} (draft)`, draft],
            ] as const,
    ),
];

describe("a merged story document text in the collaborative client", () => {
    it.each(DISJOINT_MERGES.map((fixture) => [fixture.name, fixture]))(
        "imports the merge of %s without a warning and exports the same bytes",
        async (_name, fixture) => {
            const merged = mergeDomainStoryText(
                MERGE_BASE,
                fixture.external,
                fixture.draft,
            );
            const modeler = mountClient();

            const { warnings } = await modeler.importText(merged);

            expect(warnings).toEqual([]);
            expect(modeler.exportText()).toBe(merged);
        },
    );

    it("writes an icon set without icons without its name, so the merge never keeps one", async () => {
        const named = JSON.parse(MERGE_BASE) as {
            iconSet: Record<string, unknown>;
            domainStory: { businessObjects: unknown[] };
        };
        named.iconSet = { name: "Multiplex", actors: {}, workObjects: {} };
        named.domainStory.businessObjects = [];
        const modeler = mountClient();

        const { warnings } = await modeler.importText(JSON.stringify(named));

        expect(warnings).toEqual([]);
        expect(
            (JSON.parse(modeler.exportText()) as typeof named).iconSet,
        ).toEqual({ name: "", actors: {}, workObjects: {} });
    });

    it("M1: keeps the client's own text whose activity names a missing group in parent", async () => {
        const exportedWithTitle = async (title: string): Promise<string> => {
            const story = JSON.parse(MERGE_BASE) as {
                domainStory: {
                    title: string;
                    businessObjects: Record<string, unknown>[];
                };
            };
            story.domainStory.title = title;
            story.domainStory.businessObjects.find(
                (record) => record["id"] === "connection_buys",
            )!["parent"] = "shape_gone";
            const modeler = mountClient();
            const { warnings } = await modeler.importText(
                JSON.stringify(story),
            );
            expect(warnings).toEqual([]);
            return modeler.exportText();
        };
        const base = await exportedWithTitle("Before");
        const draft = await exportedWithTitle("After");
        expect(base).toContain('"parent": "shape_gone"');

        expect(mergeDomainStoryText(base, base, draft)).toBe(draft);
    });

    it.each(EVERY_FIXTURE_TEXT)(
        "holds %s as a canonical text: it imports without a warning and exports to the same bytes",
        async (_name, text) => {
            const modeler = mountClient();

            const { warnings } = await modeler.importText(text);

            expect(warnings).toEqual([]);
            expect(modeler.exportText()).toBe(text);
        },
    );
});
