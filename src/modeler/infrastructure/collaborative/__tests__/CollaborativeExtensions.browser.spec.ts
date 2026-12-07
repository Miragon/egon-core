import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import type CommandStack from "diagram-js/lib/command/CommandStack";

import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
    type CollaborativeModelerWithExtensions,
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
    modeler: CollaborativeModelerWithExtensions;
    host: HTMLElement;
}[] = [];

function mountClient(
    options: CollaborativeClientOptions = {},
): CollaborativeModelerWithExtensions {
    const modeler = createCollaborativeModeler(options);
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

/** A client showing the cinema story, counting its content changes. */
async function cinemaClient(options: CollaborativeClientOptions = {}): Promise<{
    modeler: CollaborativeModelerWithExtensions;
    exportsAtDelivery: string[];
}> {
    const modeler = mountClient(options);
    await modeler.importText(buyingACinemaTicket);
    const exportsAtDelivery: string[] = [];
    modeler.onContentChanged(() => {
        exportsAtDelivery.push(modeler.exportText());
    });
    return { modeler, exportsAtDelivery };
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

const PICKED_METHODS = [
    "addIcon",
    "exportPNG",
    "exportSVG",
    "getIconConfiguration",
    "getIcons",
    "getLabelDictionary",
    "getReplayState",
    "hasIcon",
    "loadIcons",
    "nextReplayStep",
    "previousReplayStep",
    "removeIcon",
    "renameLabels",
    "seekReplayStep",
    "setIconOrder",
    "setReplayShowGroups",
    "startReplay",
    "stopReplay",
] as const;

describe("the extensions of a collaborative client (ADR API-4)", () => {
    describe("an icon-set edit that changes the story document (ADR ICO-6)", () => {
        it("adding an icon is one content change, delivered at once with the export already updated", async () => {
            const { modeler, exportsAtDelivery } = await cinemaClient();

            modeler.extensions.addIcon("actor", "Robot", ROBOT);

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Person", "Robot"]);
        });

        it("removing an icon nothing uses is one content change, delivered with the export already updated", async () => {
            const { modeler, exportsAtDelivery } = await cinemaClient();
            modeler.extensions.addIcon("actor", "Robot", ROBOT);
            exportsAtDelivery.length = 0;

            modeler.extensions.removeIcon("actor", "Robot");

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Person"]);
        });

        it("reordering icons is one content change, delivered with the export already updated", async () => {
            const { modeler, exportsAtDelivery } = await cinemaClient();
            modeler.extensions.addIcon("actor", "Robot", ROBOT);
            exportsAtDelivery.length = 0;

            modeler.extensions.setIconOrder("actor", ["Robot", "Person"]);

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(storyOf(exportsAtDelivery[0]!).iconSet.actors),
            ).toEqual(["Robot", "Person"]);
        });

        it("loading an icon set is one content change, delivered with the export already updated", async () => {
            const { modeler, exportsAtDelivery } = await cinemaClient();

            modeler.extensions.loadIcons({
                ...modeler.extensions.getIcons(),
                workObjects: {
                    ...modeler.extensions.getIcons().workObjects,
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
        const { modeler, exportsAtDelivery } = await cinemaClient();
        const before = modeler.exportText();

        modeler.extensions.setIconOrder("actor", ["Person"]);

        expect(exportsAtDelivery).toEqual([]);
        expect(modeler.exportText()).toBe(before);
    });

    it("a rename through the label dictionary is one content change and one undo step", async () => {
        const commandStacks: CommandStack[] = [];
        const { modeler, exportsAtDelivery } = await cinemaClient({
            additionalModules: [
                {
                    __init__: ["historyProbe"],
                    historyProbe: [
                        "factory",
                        [
                            "commandStack",
                            (commandStack: CommandStack) => {
                                commandStacks.push(commandStack);
                                return {};
                            },
                        ],
                    ],
                },
            ],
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

        const renamed = modeler.extensions.renameLabels([
            { category: "workObject", originalName: "Ticket", name: "Voucher" },
        ]);

        expect(renamed).toEqual([ticketId]);
        expect(exportsAtDelivery).toHaveLength(1);
        expect(labelOf(exportsAtDelivery[0]!, ticketId)).toBe("Voucher");
        // The import's session is the newest one.
        const commandStack = commandStacks[commandStacks.length - 1]!;
        commandStack.undo();
        expect(labelOf(modeler.exportText(), ticketId)).toBe("Ticket");
        expect(commandStack.canUndo()).toBe(false);
    });

    it("a replay changes neither the story document nor delivers a content change", async () => {
        const { modeler, exportsAtDelivery } = await cinemaClient();
        const before = modeler.exportText();

        expect(modeler.extensions.startReplay().active).toBe(true);
        modeler.extensions.nextReplayStep();
        modeler.extensions.setReplayShowGroups(true);
        modeler.extensions.previousReplayStep();
        modeler.extensions.seekReplayStep(1);
        expect(modeler.extensions.stopReplay().active).toBe(false);

        expect(exportsAtDelivery).toEqual([]);
        expect(modeler.exportText()).toBe(before);
    });

    it("a visual export returns an image and changes nothing", async () => {
        const { modeler, exportsAtDelivery } = await cinemaClient();
        const before = modeler.exportText();

        const image = await modeler.extensions.exportSVG();

        expect(image.svg).toMatch(/^<svg|^<\?xml/);
        expect(image.svg).toContain("Moviegoer");
        expect(exportsAtDelivery).toEqual([]);
        expect(modeler.exportText()).toBe(before);
    });

    it("reads the icons and the label dictionary of the story the client shows", async () => {
        const { modeler } = await cinemaClient();

        expect(modeler.extensions.hasIcon("actor", "Person")).toBe(true);
        expect(
            modeler.extensions.getIconConfiguration().selected.workObject,
        ).toEqual(["Document"]);
        expect(
            modeler.extensions
                .getLabelDictionary()
                .workObjects.map((entry) => entry.name),
        ).toEqual(["Ticket"]);
        expect(modeler.extensions.getReplayState().active).toBe(false);
    });

    describe("its surface", () => {
        it("offers exactly the picked methods of EgonClient, and no import, export, on, off or destroy", () => {
            const { extensions } = createCollaborativeModeler();

            expect(Object.keys(extensions).sort()).toEqual([...PICKED_METHODS]);
            for (const name of ["import", "export", "on", "off", "destroy"]) {
                expect(name in extensions).toBe(false);
            }
        });

        it("is typed as exactly that pick", () => {
            expectTypeOf<keyof CollaborativeExtensions>().toEqualTypeOf<
                (typeof PICKED_METHODS)[number]
            >();
            expectTypeOf<
                CollaborativeModelerWithExtensions["extensions"]
            >().toEqualTypeOf<CollaborativeExtensions>();
        });
    });

    describe("before the client is attached", () => {
        it("refuses every call", async () => {
            const { extensions } = createCollaborativeModeler();
            const attachFirst = new Error(
                "Attach the client to a host before using its extensions",
            );

            expect(() => extensions.getIcons()).toThrow(attachFirst);
            expect(() => extensions.addIcon("actor", "Robot", ROBOT)).toThrow(
                attachFirst,
            );
            await expect(extensions.exportSVG()).rejects.toThrow(attachFirst);
            await expect(extensions.exportPNG()).rejects.toThrow(attachFirst);
        });
    });

    describe("once the client is destroyed", () => {
        const destroyed = new Error("The client has been destroyed");

        it.each([
            ["loadIcons", (x: CollaborativeExtensions) => x.loadIcons({})],
            [
                "addIcon",
                (x: CollaborativeExtensions) =>
                    x.addIcon("actor", "Robot", ROBOT),
            ],
            [
                "removeIcon",
                (x: CollaborativeExtensions) => x.removeIcon("actor", "Person"),
            ],
            ["getIcons", (x: CollaborativeExtensions) => x.getIcons()],
            [
                "hasIcon",
                (x: CollaborativeExtensions) => x.hasIcon("actor", "Person"),
            ],
            [
                "getIconConfiguration",
                (x: CollaborativeExtensions) => x.getIconConfiguration(),
            ],
            [
                "setIconOrder",
                (x: CollaborativeExtensions) =>
                    x.setIconOrder("actor", ["Person"]),
            ],
            [
                "getLabelDictionary",
                (x: CollaborativeExtensions) => x.getLabelDictionary(),
            ],
            [
                "renameLabels",
                (x: CollaborativeExtensions) =>
                    x.renameLabels([
                        {
                            category: "workObject",
                            originalName: "Ticket",
                            name: "Voucher",
                        },
                    ]),
            ],
            [
                "getReplayState",
                (x: CollaborativeExtensions) => x.getReplayState(),
            ],
            ["startReplay", (x: CollaborativeExtensions) => x.startReplay()],
            ["stopReplay", (x: CollaborativeExtensions) => x.stopReplay()],
            [
                "nextReplayStep",
                (x: CollaborativeExtensions) => x.nextReplayStep(),
            ],
            [
                "previousReplayStep",
                (x: CollaborativeExtensions) => x.previousReplayStep(),
            ],
            [
                "seekReplayStep",
                (x: CollaborativeExtensions) => x.seekReplayStep(0),
            ],
            [
                "setReplayShowGroups",
                (x: CollaborativeExtensions) => x.setReplayShowGroups(true),
            ],
        ])("%s throws", async (_name, call) => {
            const { modeler } = await cinemaClient();
            const { extensions } = modeler;
            modeler.destroy();

            expect(() => call(extensions)).toThrow(destroyed);
        });

        it.each([
            [
                "exportSVG",
                (x: CollaborativeExtensions) =>
                    x.exportSVG() as Promise<unknown>,
            ],
            ["exportPNG", (x: CollaborativeExtensions) => x.exportPNG()],
        ])("%s rejects", async (_name, exportImage) => {
            const { modeler } = await cinemaClient();
            const { extensions } = modeler;
            modeler.destroy();

            await expect(exportImage(extensions)).rejects.toThrow(destroyed);
        });

        it("throws also when a content listener destroyed the client, before the canvas is gone", async () => {
            const { modeler } = await cinemaClient();
            const outcomes: unknown[] = [];
            modeler.onContentChanged(() => {
                modeler.destroy();
                try {
                    modeler.extensions.getIcons();
                } catch (error) {
                    outcomes.push(error);
                }
            });

            modeler.extensions.addIcon("actor", "Robot", ROBOT);

            expect(outcomes).toEqual([destroyed]);
        });
    });
});
