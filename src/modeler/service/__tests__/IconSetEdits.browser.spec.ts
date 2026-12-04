// Browser tier: the client runs on the real canvas, and some cases import a
// story or run a command through the command stack (ADR TST-2).
import type CommandStack from "diagram-js/lib/command/CommandStack";
import { afterEach, describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import type { EgonClient } from "../EgonClient";
import type { DirtyFlagService } from "../DirtyFlagService";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { IconSetData } from "../../../iconSet/domain/IconTypes";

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
     * the events of the import delivered, so the story starts clean.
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
        defaultIcons: IconSetData | false,
    ): Promise<TestDiagram> {
        const diagram = await createTestDiagram({ defaultIcons });
        diagrams.push(diagram);
        return diagram;
    }

    function dirtyFlag(diagram: TestDiagram): DirtyFlagService {
        return diagram.services.get<DirtyFlagService>(
            "domainStoryDirtyFlagService",
        );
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

            it("marks the story dirty without adding an undo step", async () => {
                const diagram = await aClient();
                expect(dirtyFlag(diagram).dirty).toBe(false);

                edit(diagram.client);

                expect(dirtyFlag(diagram).dirty).toBe(true);
                expect(commandStack(diagram).canUndo()).toBe(false);
            });
        },
    );

    describe.each(Object.entries(UNCHANGING_EDITS))("%s", (_name, edit) => {
        it("fires no story.changed and leaves the story clean", async () => {
            const diagram = await aClient();
            const before = diagram.client.export();

            await diagram.events.none("story.changed", () =>
                edit(diagram.client),
            );

            expect(diagram.client.export()).toEqual(before);
            expect(dirtyFlag(diagram).dirty).toBe(false);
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

    it("keeps the story dirty when undo takes back every command after an icon-set edit", async () => {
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
        expect(dirtyFlag(diagram).dirty).toBe(true);
        expect(
            Object.keys(diagram.client.export().iconSet.workObjects),
        ).toEqual(["Document", "Ticket"]);
    });

    it("leaves the story clean after an import that follows an icon-set edit", async () => {
        const diagram = await aClient();
        diagram.client.addIcon("workObject", "Ticket", artwork("ticket"));

        diagram.client.import(
            aStory()
                .actor("actor_clerk", { icon: "Person", label: "Clerk" })
                .toDocument(HOST_ICONS),
        );

        expect(dirtyFlag(diagram).dirty).toBe(false);
    });

    it("starts clean on a client created with icons, because they are part of setting up the editor session", async () => {
        const diagram = await aClientCreatedWith(HOST_ICONS);

        expect(dirtyFlag(diagram).dirty).toBe(false);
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
        expect(dirtyFlag(diagram).dirty).toBe(false);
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
        expect(dirtyFlag(diagram).dirty).toBe(false);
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
