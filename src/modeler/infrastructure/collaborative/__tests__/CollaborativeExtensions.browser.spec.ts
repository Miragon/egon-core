import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";

import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
    type CollaborativeClientWithExtensions,
} from "../createCollaborativeModeler";
import type { CollaborativeExtensions } from "../../../service/CollaborativeExtensions";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * Browser tier: the extensions edit the icon set and rename labels on a real
 * canvas, and replay and visual export read it (ADR TST-2). The client
 * mounts through its production factory, as a contract host mounts it, so
 * the extensions are tested where a host reaches them (ADR API-4).
 */

const ROBOT =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-artwork="robot"><rect x="4" y="4" width="16" height="16"/></svg>';

const mounted: {
    client: CollaborativeClientWithExtensions;
    host: HTMLElement;
}[] = [];

function mountClient(
    options: CollaborativeClientOptions = {},
): CollaborativeClientWithExtensions {
    const client = createCollaborativeModeler(options);
    const host = attachedHost();
    client.attachTo(host);
    mounted.push({ client, host });
    return client;
}

afterEach(() => {
    mounted.splice(0).forEach(({ client, host }) => {
        client.destroy();
        host.parentElement?.remove();
    });
});

/** A client showing the cinema story, counting its content changes. */
async function cinemaClient(options: CollaborativeClientOptions = {}): Promise<{
    client: CollaborativeClientWithExtensions;
    exportsAtDelivery: string[];
}> {
    const client = mountClient(options);
    await client.importText(buyingACinemaTicket);
    const exportsAtDelivery: string[] = [];
    client.onContentChanged(() => {
        exportsAtDelivery.push(client.exportText());
    });
    return { client, exportsAtDelivery };
}

/**
 * Records the history of every editor session that is not destroyed: between
 * imports only the live one's.
 */
function recordedHistories(): {
    module: ModuleDeclaration;
    current(): CommandStack;
} {
    const commandStacks: CommandStack[] = [];
    return {
        module: {
            __init__: ["historyProbe"],
            historyProbe: [
                "factory",
                [
                    "commandStack",
                    "eventBus",
                    (commandStack: CommandStack, eventBus: EventBus) => {
                        commandStacks.push(commandStack);
                        // An import lets its rehearsal go and keeps the
                        // live session (ADR ARC-8).
                        eventBus.on("diagram.destroy", () => {
                            commandStacks.splice(
                                commandStacks.indexOf(commandStack),
                                1,
                            );
                        });
                        return {};
                    },
                ],
            ],
        },
        current: () => commandStacks[commandStacks.length - 1]!,
    };
}

/** The cinema story, with Robot added to the actors of its icon set. */
function cinemaStoryWithRobotActor(): string {
    const story = JSON.parse(buyingACinemaTicket) as {
        iconSet: { actors: Record<string, string> };
    };
    story.iconSet.actors = { ...story.iconSet.actors, Robot: ROBOT };
    return JSON.stringify(story);
}

function storyOf(text: string) {
    return JSON.parse(text) as {
        iconSet: {
            actors: Record<string, string>;
            workObjects: Record<string, string>;
        };
        domainStory: {
            businessObjects: { id: string; name?: string }[];
        };
    };
}

describe("the extensions of a collaborative client (ADR API-4)", () => {
    describe("an icon-set edit that changes the story document (ADR ICO-6)", () => {
        it("adding an icon is one content change, delivered at once with the export already updated", async () => {
            const { client, exportsAtDelivery } = await cinemaClient();

            client.extensions.addIcon("actor", "Robot", ROBOT);

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Person", "Robot"]);
        });

        it("removing an icon nothing uses is one content change, delivered with the export already updated", async () => {
            const { client, exportsAtDelivery } = await cinemaClient();
            client.extensions.addIcon("actor", "Robot", ROBOT);
            exportsAtDelivery.length = 0;

            client.extensions.removeIcon("actor", "Robot");

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Person"]);
        });

        it("reordering icons is one content change, delivered with the export already updated", async () => {
            const { client, exportsAtDelivery } = await cinemaClient();
            client.extensions.addIcon("actor", "Robot", ROBOT);
            exportsAtDelivery.length = 0;

            client.extensions.setIconOrder("actor", ["Robot", "Person"]);

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Robot", "Person"]);
        });

        it("loading an icon set is one content change, delivered with the export already updated", async () => {
            const { client, exportsAtDelivery } = await cinemaClient();

            client.extensions.loadIcons({
                ...client.extensions.getIcons(),
                workObjects: {
                    ...client.extensions.getIcons().workObjects,
                    Robot: ROBOT,
                },
            });

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.workObjects),
            ).toEqual(["Document", "Robot"]);
        });
    });

    it("an icon-set edit that leaves the story document as it is is no content change", async () => {
        const { client, exportsAtDelivery } = await cinemaClient();
        const before = client.exportText();

        client.extensions.setIconOrder("actor", ["Person"]);

        expect(exportsAtDelivery).toEqual([]);
        expect(client.exportText()).toBe(before);
    });

    it("a rename through the label dictionary is one content change and one undo step", async () => {
        const history = recordedHistories();
        const { client, exportsAtDelivery } = await cinemaClient({
            additionalModules: [history.module],
        });
        const labelOf = (text: string, id: string) =>
            storyOf(text).domainStory.businessObjects.find(
                (element) => element.id === id,
            )?.name;
        const ticketId = storyOf(
            buyingACinemaTicket,
        ).domainStory.businessObjects.find(
            (element) => element.name === "Ticket",
        )!.id;

        const renamed = client.extensions.renameLabels([
            {
                category: "workObject",
                originalLabel: "Ticket",
                label: "Voucher",
            },
        ]);

        expect(renamed).toEqual([ticketId]);
        expect(exportsAtDelivery).toHaveLength(1);
        expect(labelOf(exportsAtDelivery[0]!, ticketId)).toBe("Voucher");
        const commandStack = history.current();
        commandStack.undo();
        expect(labelOf(client.exportText(), ticketId)).toBe("Ticket");
        expect(commandStack.canUndo()).toBe(false);
    });

    it("a replay changes neither the story document nor delivers a content change", async () => {
        const { client, exportsAtDelivery } = await cinemaClient();
        const before = client.exportText();

        expect(client.extensions.startReplay().active).toBe(true);
        client.extensions.nextReplayStep();
        client.extensions.setReplayShowGroups(true);
        client.extensions.previousReplayStep();
        client.extensions.seekReplayStep(1);
        expect(client.extensions.stopReplay().active).toBe(false);

        expect(exportsAtDelivery).toEqual([]);
        expect(client.exportText()).toBe(before);
    });

    describe("a replay that ends without a replay call (ADR EDT-4)", () => {
        it("is already stopped when the content change of a rename is delivered", async () => {
            const { client } = await cinemaClient();
            const replayActiveAtDelivery: boolean[] = [];
            client.onContentChanged(() => {
                replayActiveAtDelivery.push(
                    client.extensions.getReplayState().active,
                );
            });
            client.extensions.startReplay();

            client.extensions.renameLabels([
                {
                    category: "workObject",
                    originalLabel: "Ticket",
                    label: "Voucher",
                },
            ]);

            expect(replayActiveAtDelivery).toEqual([false]);
        });

        it("is already stopped when the content change of an undo is delivered", async () => {
            const history = recordedHistories();
            const { client } = await cinemaClient({
                additionalModules: [history.module],
            });
            client.extensions.renameLabels([
                {
                    category: "workObject",
                    originalLabel: "Ticket",
                    label: "Voucher",
                },
            ]);
            const replayActiveAtDelivery: boolean[] = [];
            client.onContentChanged(() => {
                replayActiveAtDelivery.push(
                    client.extensions.getReplayState().active,
                );
            });
            client.extensions.startReplay();

            history.current().undo();

            expect(replayActiveAtDelivery).toEqual([false]);
        });

        it("is stopped by an import, which also brings its icon set, as the host reads once importText has settled", async () => {
            const { client, exportsAtDelivery } = await cinemaClient();
            client.extensions.startReplay();

            await client.importText(cinemaStoryWithRobotActor());

            expect(client.extensions.getReplayState().active).toBe(false);
            expect(Object.keys(client.extensions.getIcons().actors)).toEqual([
                "Person",
                "Robot",
            ]);
            expect(exportsAtDelivery).toEqual([]);
        });
    });

    it("a successful import cancels a PNG export that is still pending (ADR DOC-3)", async () => {
        const { client } = await cinemaClient();

        const pendingExport = client.extensions.exportPNG();
        await client.importText(client.exportText());

        await expect(pendingExport).rejects.toMatchObject({
            name: "AbortError",
        });
    });

    it("a visual export returns an image and changes nothing", async () => {
        const { client, exportsAtDelivery } = await cinemaClient();
        const before = client.exportText();

        const image = await client.extensions.exportSVG();

        expect(image.svg).toMatch(/^<svg|^<\?xml/);
        expect(image.svg).toContain("Moviegoer");
        expect(exportsAtDelivery).toEqual([]);
        expect(client.exportText()).toBe(before);
    });

    it("reads the icons and the label dictionary of the story the client shows", async () => {
        const { client } = await cinemaClient();

        expect(client.extensions.hasIcon("actor", "Person")).toBe(true);
        expect(
            client.extensions.getIconConfiguration().selected.workObject,
        ).toEqual(["Document"]);
        expect(
            client.extensions
                .getLabelDictionary()
                .workObjects.map((entry) => entry.label),
        ).toEqual(["Ticket"]);
        expect(client.extensions.getReplayState().active).toBe(false);
    });

    describe("once the client is destroyed", () => {
        const destroyed = new Error("The client has been destroyed");

        it.each([
            [
                "loadIcons",
                (extensions: CollaborativeExtensions) =>
                    extensions.loadIcons({}),
            ],
            [
                "addIcon",
                (extensions: CollaborativeExtensions) =>
                    extensions.addIcon("actor", "Robot", ROBOT),
            ],
            [
                "removeIcon",
                (extensions: CollaborativeExtensions) =>
                    extensions.removeIcon("actor", "Person"),
            ],
            [
                "getIcons",
                (extensions: CollaborativeExtensions) => extensions.getIcons(),
            ],
            [
                "hasIcon",
                (extensions: CollaborativeExtensions) =>
                    extensions.hasIcon("actor", "Person"),
            ],
            [
                "getIconConfiguration",
                (extensions: CollaborativeExtensions) =>
                    extensions.getIconConfiguration(),
            ],
            [
                "setIconOrder",
                (extensions: CollaborativeExtensions) =>
                    extensions.setIconOrder("actor", ["Person"]),
            ],
            [
                "getLabelDictionary",
                (extensions: CollaborativeExtensions) =>
                    extensions.getLabelDictionary(),
            ],
            [
                "renameLabels",
                (extensions: CollaborativeExtensions) =>
                    extensions.renameLabels([
                        {
                            category: "workObject",
                            originalLabel: "Ticket",
                            label: "Voucher",
                        },
                    ]),
            ],
            [
                "getReplayState",
                (extensions: CollaborativeExtensions) =>
                    extensions.getReplayState(),
            ],
            [
                "startReplay",
                (extensions: CollaborativeExtensions) =>
                    extensions.startReplay(),
            ],
            [
                "stopReplay",
                (extensions: CollaborativeExtensions) =>
                    extensions.stopReplay(),
            ],
            [
                "nextReplayStep",
                (extensions: CollaborativeExtensions) =>
                    extensions.nextReplayStep(),
            ],
            [
                "previousReplayStep",
                (extensions: CollaborativeExtensions) =>
                    extensions.previousReplayStep(),
            ],
            [
                "seekReplayStep",
                (extensions: CollaborativeExtensions) =>
                    extensions.seekReplayStep(0),
            ],
            [
                "setReplayShowGroups",
                (extensions: CollaborativeExtensions) =>
                    extensions.setReplayShowGroups(true),
            ],
        ])("%s throws", async (_name, call) => {
            const { client } = await cinemaClient();
            const { extensions } = client;
            client.destroy();

            expect(() => call(extensions)).toThrow(destroyed);
        });

        it.each([
            [
                "exportSVG",
                (extensions: CollaborativeExtensions) =>
                    extensions.exportSVG() as Promise<unknown>,
            ],
            [
                "exportPNG",
                (extensions: CollaborativeExtensions) => extensions.exportPNG(),
            ],
        ])("%s rejects", async (_name, exportImage) => {
            const { client } = await cinemaClient();
            const { extensions } = client;
            client.destroy();

            await expect(exportImage(extensions)).rejects.toThrow(destroyed);
        });

        it("throws also when a content listener destroyed the client, before the canvas is gone", async () => {
            const { client } = await cinemaClient();
            const outcomes: unknown[] = [];
            client.onContentChanged(() => {
                client.destroy();
                try {
                    client.extensions.getIcons();
                } catch (error) {
                    outcomes.push(error);
                }
            });

            client.extensions.addIcon("actor", "Robot", ROBOT);

            expect(outcomes).toEqual([destroyed]);
        });
    });
});
