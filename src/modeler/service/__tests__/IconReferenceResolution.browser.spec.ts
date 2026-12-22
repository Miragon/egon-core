// Browser tier: every case imports story documents through the client, which
// draws their actors and work objects on the real canvas (ADR TST-2).
import { afterEach, describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../story/domain/elementTypes";

function artwork(marker: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ' +
        `data-artwork="${marker}"><circle cx="12" cy="12" r="10"/></svg>`
    );
}

const PERSON = artwork("person");
const DOCUMENT = artwork("document");
const BOSS_OF_STORY_A = artwork("boss-of-story-a");
const BOSS_OF_HOST = artwork("boss-of-host");

const HOST_ICONS = {
    name: "host icons",
    actors: { Person: PERSON },
    workObjects: { Document: DOCUMENT },
};

/** Story A brings its own custom actor icon, "Boss". */
function storyA(): DomainStoryDocument {
    return aStory()
        .titled("story A")
        .actor("actor_boss", { icon: "Boss", label: "Boss" })
        .toDocument({
            name: "icons of story A",
            actors: { Boss: BOSS_OF_STORY_A, Person: PERSON },
        });
}

/**
 * Story B refers to "Boss", but its icon set lacks it, as egon.io writes a
 * document whose used icon was deselected.
 */
function storyB(): DomainStoryDocument {
    return aStory()
        .titled("story B")
        .actor("actor_boss", { icon: "Boss", label: "Boss" })
        .actor("actor_person", {
            icon: "Person",
            label: "Clerk",
            at: { x: 300, y: 100 },
        })
        .toDocument({ name: "icons of story B", actors: { Person: PERSON } });
}

/** A story document from before icon sets: the bare element array. */
function storyWithoutIconSet(): DomainStoryDocument {
    return [
        ...aStory()
            .actor("actor_person", { icon: "Person", label: "Clerk" })
            .build(),
        { info: "a story without an icon set" },
        { version: "1.5.0" },
    ] as unknown as DomainStoryDocument;
}

/** A story document from before icon sets: the `dst` envelope alone. */
function dstEnvelopeWithoutIconSet(): DomainStoryDocument {
    return {
        dst: aStory()
            .actor("actor_person", { icon: "Person", label: "Clerk" })
            .build(),
    } as unknown as DomainStoryDocument;
}

function elementType(document: DomainStoryDocument, id: string): string {
    const record = (
        document.domainStory.businessObjects as readonly {
            id: string;
            type: string;
        }[]
    ).find((element) => element.id === id);
    return record!.type;
}

describe("icon references resolve from registered icons and the document only (ADR ICO-7)", () => {
    const diagrams: TestDiagram[] = [];

    async function aClient(
        config: Parameters<typeof createTestDiagram>[0] = {},
    ): Promise<TestDiagram> {
        const diagram = await createTestDiagram(config);
        diagrams.push(diagram);
        return diagram;
    }

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    describe("a reference the document's icon set does not resolve", () => {
        it("stays unresolved after an earlier story brought that icon, as in a fresh client", async () => {
            const fresh = await aClient();
            fresh.client.import(storyB());
            const used = await aClient();
            used.client.import(storyA());

            used.client.import(storyB());

            const exported = used.client.export();
            expect(exported).toEqual(fresh.client.export());
            expect(Object.keys(exported.iconSet.actors)).toEqual(["Person"]);
            expect(JSON.stringify(exported)).not.toContain("boss-of-story-a");
            expect(used.client.getIconConfiguration().catalog).toEqual(
                fresh.client.getIconConfiguration().catalog,
            );
        });

        it("resolves from artwork the host registered, not from the artwork an earlier story brought", async () => {
            const fresh = await aClient();
            fresh.client.addIcon("actor", "Boss", BOSS_OF_HOST);
            fresh.client.import(storyB());
            const used = await aClient();
            used.client.addIcon("actor", "Boss", BOSS_OF_HOST);
            used.client.import(storyA());

            used.client.import(storyB());

            const exported = used.client.export();
            expect(exported).toEqual(fresh.client.export());
            expect(exported.iconSet.actors["Boss"]).toContain(
                'data-artwork="boss-of-host"',
            );
            expect(JSON.stringify(exported)).not.toContain("boss-of-story-a");
        });

        it("stays without artwork in the visual export after an earlier story brought that icon", async () => {
            const { client } = await aClient();
            client.import(storyA());

            client.import(storyB());

            const { svg } = await client.exportSVG();
            expect(svg).not.toContain("boss-of-story-a");
            expect(svg).toContain('data-artwork="person"');
        });

        it("is not repaired to the hyphenated name of an icon an earlier story brought", async () => {
            const spacedReference = aStory()
                .titled("spaced reference")
                .actor("actor_boss", { icon: "Big Boss", label: "Boss" })
                .toDocument({ actors: { Person: PERSON } });
            const fresh = await aClient();
            fresh.client.import(structuredClone(spacedReference));
            const used = await aClient();
            used.client.import(
                aStory()
                    .actor("actor_boss", { icon: "Big-Boss", label: "Boss" })
                    .toDocument({ actors: { "Big-Boss": BOSS_OF_STORY_A } }),
            );

            used.client.import(structuredClone(spacedReference));

            expect(elementType(used.client.export(), "actor_boss")).toBe(
                `${ElementType.ACTOR}Big Boss`,
            );
            expect(used.client.export()).toEqual(fresh.client.export());
        });
    });

    describe("a story document without an icon set", () => {
        it("gets the initial icon set the host configured", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "host icons",
                selected: { actor: ["Person"], workObject: ["Document"] },
            });
            expect(client.export().iconSet.name).toBe("host icons");
        });

        it("gets the icon set of the host's last loadIcons call", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });
            client.loadIcons({
                name: "loaded by the host",
                actors: { Boss: BOSS_OF_HOST },
                workObjects: { Document: DOCUMENT },
            });

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "loaded by the host",
                selected: { actor: ["Boss"], workObject: ["Document"] },
            });
        });

        it("gets the host's icon set in the legacy dst envelope as well", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });

            client.import(dstEnvelopeWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "host icons",
                selected: { actor: ["Person"], workObject: ["Document"] },
            });
        });

        it("keeps the name the host chose when a later loadIcons call gives none, not the name an earlier story brought", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });
            client.import(storyA());
            client.loadIcons({ actors: { Person: PERSON } });
            expect(client.export().iconSet.name).toBe("icons of story A");

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "host icons",
                selected: { actor: ["Person"], workObject: [] },
            });
            expect(client.export().iconSet.name).toBe("host icons");
        });

        it("does not get the icon set an earlier story document brought", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });
            client.import(storyA());

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "host icons",
                selected: { actor: ["Person"], workObject: ["Document"] },
            });
            expect(JSON.stringify(client.export())).not.toContain(
                "boss-of-story-a",
            );
        });

        it("does not keep the icon-set edits made in an earlier story", async () => {
            const { client } = await aClient({ initialIconSet: HOST_ICONS });
            client.import(storyA());
            client.addIcon("actor", "Extra", artwork("extra"));
            client.setIconOrder("actor", ["Extra", "Person", "Boss"]);
            client.removeIcon("actor", "Boss");

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "host icons",
                selected: { actor: ["Person"], workObject: ["Document"] },
            });
        });

        it("stays without icons when the host chose none, as in a fresh client", async () => {
            const { client } = await aClient();
            client.import(storyA());

            client.import(storyWithoutIconSet());

            expect(client.getIconConfiguration()).toMatchObject({
                name: "",
                selected: { actor: [], workObject: [] },
            });
        });
    });
});
