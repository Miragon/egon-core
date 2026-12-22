// Browser tier: the client runs on the real canvas, and some cases import a
// story or run a command through the command stack (ADR TST-2).
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import { afterEach, describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import type { EgonClient } from "../EgonClient";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { IconSetData } from "../../../iconSet/domain/IconTypes";
import { clickOn, clientPointOf } from "../../../__tests__/helpers/pointer";
import { isActor } from "../../../story/domain/elementPredicates";
import { iconNameOf } from "../../../story/domain/elementTypes";

function artwork(marker: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ' +
        `data-artwork="${marker}"><circle cx="12" cy="12" r="10"/></svg>`
    );
}

const PERSON = artwork("person");
const ROBOT = artwork("robot");
const DOCUMENT = artwork("document");

const HOST_ICONS = {
    name: "host icons",
    actors: { Person: PERSON, Robot: ROBOT },
    workObjects: { Document: DOCUMENT },
};

/** The icon set a story document carries, by icon name and artwork marker. */
interface WrittenIconSet {
    readonly name: string;
    readonly actors: readonly [string, string][];
    readonly workObjects: readonly [string, string][];
}

function markers(icons: Record<string, string>): [string, string][] {
    return Object.entries(icons).map(([name, svg]) => [
        name,
        /data-artwork="([^"]*)"/.exec(svg)?.[1] ?? "",
    ]);
}

function writtenIconSet(document: DomainStoryDocument): WrittenIconSet {
    return {
        name: document.iconSet.name,
        actors: markers(document.iconSet.actors),
        workObjects: markers(document.iconSet.workObjects),
    };
}

interface IconSetEdit {
    readonly edit: (client: EgonClient) => void;
    readonly written: WrittenIconSet;
}

const CHANGING_EDITS: Record<string, IconSetEdit> = {
    "loadIcons with another icon set": {
        edit: (client) =>
            client.loadIcons({
                name: "other icons",
                actors: { Boss: artwork("boss") },
            }),
        written: {
            name: "other icons",
            actors: [["Boss", "boss"]],
            workObjects: [],
        },
    },
    "addIcon with a new icon": {
        edit: (client) =>
            client.addIcon("workObject", "Ticket", artwork("ticket")),
        written: {
            name: "host icons",
            actors: [
                ["Person", "person"],
                ["Robot", "robot"],
            ],
            workObjects: [
                ["Document", "document"],
                ["Ticket", "ticket"],
            ],
        },
    },
    "addIcon with new artwork for an icon of the icon set": {
        edit: (client) =>
            client.addIcon("actor", "Person", artwork("new person")),
        written: {
            name: "host icons",
            actors: [
                ["Person", "new person"],
                ["Robot", "robot"],
            ],
            workObjects: [["Document", "document"]],
        },
    },
    "removeIcon of an icon of the icon set": {
        edit: (client) => client.removeIcon("actor", "Robot"),
        written: {
            name: "host icons",
            actors: [["Person", "person"]],
            workObjects: [["Document", "document"]],
        },
    },
    "setIconOrder with another order": {
        edit: (client) => client.setIconOrder("actor", ["Robot", "Person"]),
        written: {
            name: "host icons",
            actors: [
                ["Robot", "robot"],
                ["Person", "person"],
            ],
            workObjects: [["Document", "document"]],
        },
    },
};

const UNCHANGING_EDITS: Record<string, (client: EgonClient) => void> = {
    "loadIcons with an equal icon set": (client) =>
        client.loadIcons(structuredClone(HOST_ICONS)),
    "loadIcons with the same icons and no name": (client) =>
        client.loadIcons({
            actors: { Person: PERSON, Robot: ROBOT },
            workObjects: { Document: DOCUMENT },
        }),
    "addIcon with the artwork the icon already has": (client) =>
        client.addIcon("actor", "Person", PERSON),
    "removeIcon of an icon that is not in the icon set": (client) =>
        client.removeIcon("workObject", "Robot"),
    "setIconOrder with the current order": (client) =>
        client.setIconOrder("actor", ["Person", "Robot"]),
};

describe("icon-set edits are story changes (ADR ICO-6)", () => {
    const diagrams: TestDiagram[] = [];

    /**
     * A client showing an imported story drawn with the host's icons, with
     * the events of the import delivered, so none of them is still pending.
     */
    async function aClient(): Promise<TestDiagram> {
        const diagram = await aClientCreatedWith(HOST_ICONS);
        diagram.client.import(
            aStory().titled("imported").toDocument(HOST_ICONS),
        );
        await diagram.events.flush();
        return diagram;
    }

    async function aClientCreatedWith(
        initialIconSet: IconSetData | false,
    ): Promise<TestDiagram> {
        const diagram = await createTestDiagram({ initialIconSet });
        diagrams.push(diagram);
        return diagram;
    }

    function commandStack(diagram: TestDiagram): CommandStack {
        return diagram.services.get<CommandStack>("commandStack");
    }

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    describe.each(Object.entries(CHANGING_EDITS))(
        "%s",
        (_name, { edit, written }) => {
            it("fires story.changed once the export carries the change", async () => {
                const diagram = await aClient();
                let writtenAtDelivery: WrittenIconSet | undefined;
                diagram.client.on("story.changed", () => {
                    writtenAtDelivery = writtenIconSet(diagram.client.export());
                });

                edit(diagram.client);
                await diagram.events.flush();

                expect(writtenAtDelivery).toEqual(written);
            });

            it("still fires icons.changed", async () => {
                const diagram = await aClient();
                const iconsChanged = diagram.events.next("icons.changed");

                edit(diagram.client);

                await expect(iconsChanged).resolves.toEqual(
                    diagram.client.getIcons(),
                );
            });

            it("adds no undo step", async () => {
                const diagram = await aClient();

                edit(diagram.client);

                expect(commandStack(diagram).canUndo()).toBe(false);
            });
        },
    );

    describe.each(Object.entries(UNCHANGING_EDITS))("%s", (_name, edit) => {
        it("fires no story.changed and leaves the export as it was", async () => {
            const diagram = await aClient();
            const before = diagram.client.export();

            await diagram.events.none("story.changed", () =>
                edit(diagram.client),
            );

            expect(diagram.client.export()).toEqual(before);
        });
    });

    it("debounces a burst of icon-set edits into one story.changed", async () => {
        const diagram = await aClient();
        let deliveries = 0;
        diagram.client.on("story.changed", () => deliveries++);

        diagram.client.addIcon("actor", "Boss", artwork("boss"));
        diagram.client.setIconOrder("actor", ["Boss", "Person", "Robot"]);
        diagram.client.removeIcon("actor", "Robot");
        await diagram.events.flush();

        expect(deliveries).toBe(1);
    });

    it("keeps an icon-set edit in the export when undo takes back every command after it", async () => {
        const diagram = await aClient();
        diagram.client.import(
            aStory()
                .actor("actor_clerk", {
                    icon: "Person",
                    label: "Clerk",
                    at: { x: 300, y: 300 },
                })
                .toDocument(HOST_ICONS),
        );
        diagram.client.addIcon("workObject", "Ticket", artwork("ticket"));
        diagram.client.alignToOrigin();
        expect(commandStack(diagram).canUndo()).toBe(true);

        commandStack(diagram).undo();

        expect(commandStack(diagram).canUndo()).toBe(false);
        expect(
            Object.keys(diagram.client.export().iconSet.workObjects),
        ).toEqual(["Document", "Ticket"]);
    });

    it("exports the icons a client was created with as its icon set", async () => {
        const diagram = await aClientCreatedWith(HOST_ICONS);

        expect(writtenIconSet(diagram.client.export())).toEqual({
            name: "host icons",
            actors: [
                ["Person", "person"],
                ["Robot", "robot"],
            ],
            workObjects: [["Document", "document"]],
        });
    });

    it("fires no story.changed for removing the last actor icon while an actor uses it, but still fires icons.changed", async () => {
        const icons = {
            name: "one actor",
            actors: { Person: PERSON },
            workObjects: { Document: DOCUMENT },
        };
        const diagram = await aClientCreatedWith(icons);
        diagram.client.import(
            aStory()
                .actor("actor_clerk", { icon: "Person", label: "Clerk" })
                .toDocument(icons),
        );
        await diagram.events.flush();
        const iconsChanged = diagram.events.next("icons.changed");

        await diagram.events.none("story.changed", () =>
            diagram.client.removeIcon("actor", "Person"),
        );

        await expect(iconsChanged).resolves.toEqual({
            actors: {},
            workObjects: { Document: DOCUMENT },
        });
        expect(writtenIconSet(diagram.client.export())).toEqual({
            name: "one actor",
            actors: [["Person", "person"]],
            workObjects: [["Document", "document"]],
        });
    });

    it("fires no story.changed for naming the icon set of a client without icons, because the export writes no name then", async () => {
        const diagram = await aClientCreatedWith(false);

        await diagram.events.none("story.changed", () =>
            diagram.client.loadIcons({ name: "named" }),
        );

        expect(diagram.client.export().iconSet).toEqual({
            name: "",
            actors: {},
            workObjects: {},
        });
    });

    it("a host icon whose icon name contains an element type is offered in the palette and drawn", async () => {
        const diagram = await aClient();
        const canvas = diagram.services.get<Canvas>("canvas");
        const elementRegistry =
            diagram.services.get<ElementRegistry>("elementRegistry");

        diagram.client.addIcon(
            "actor",
            "domainStory:actorBoss",
            artwork("boss"),
        );
        const entry = diagram.container.querySelector(
            '.djs-palette [data-action="domainStory-actordomainStory:actorBoss"]',
        );
        expect(entry).not.toBeNull();
        const placement = clickOn(entry!);
        placement.moveTo(
            clientPointOf(canvas, { x: 400, y: 300 }),
            elementRegistry.getGraphics(canvas.getRootElement()),
        );
        placement.release();

        const actors = elementRegistry.filter(isActor);
        expect(actors.map((actor) => iconNameOf(actor["type"]))).toEqual([
            "domainStory:actorBoss",
        ]);
        expect(
            elementRegistry
                .getGraphics(actors[0]!)
                .querySelector('[data-artwork="boss"]'),
        ).not.toBeNull();
    });

    it("delivers a command and an icon-set edit in one debounce window as one story.changed", async () => {
        const diagram = await aClient();
        diagram.client.import(
            aStory()
                .actor("actor_clerk", {
                    icon: "Person",
                    label: "Clerk",
                    at: { x: 300, y: 300 },
                })
                .toDocument(HOST_ICONS),
        );
        await diagram.events.flush();
        let deliveries = 0;
        diagram.client.on("story.changed", () => deliveries++);

        diagram.client.alignToOrigin();
        diagram.client.addIcon("workObject", "Ticket", artwork("ticket"));
        await diagram.events.flush();

        expect(deliveries).toBe(1);
    });
});
