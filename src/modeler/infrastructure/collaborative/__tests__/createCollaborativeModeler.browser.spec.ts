import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import type Diagram from "diagram-js";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type { Injector } from "didi";

import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
} from "../createCollaborativeModeler";
import { DiagramJsIconAdapter } from "../../DiagramJsIconAdapter";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * Browser tier: each import draws the story on a real canvas (ADR TST-2).
 * The client mounts through its production factory into a sized host, as a
 * contract host mounts it; the conformance kit covers the contract's laws,
 * this spec what the kit cannot see: the warnings an import resolves with.
 */

const mounted: { modeler: CollaborativeModeler; host: HTMLElement }[] = [];

function mountClient(
    options: CollaborativeClientOptions = {},
): CollaborativeModeler {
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

describe("createCollaborativeModeler", () => {
    it("declares Domain Storytelling as an editable notation of contract 2.0.0", () => {
        expect(createCollaborativeModeler().meta).toEqual({
            notation: "domain-story",
            apiVersion: "2.0.0",
            editable: true,
        });
    });

    it("imports an EGN 4.0.0 story document without warnings", async () => {
        const modeler = mountClient();

        await expect(modeler.importText(buyingACinemaTicket)).resolves.toEqual({
            warnings: [],
        });
    });

    it("warns about an activity the import dropped because its target is missing", async () => {
        const modeler = mountClient();
        const document = JSON.parse(buyingACinemaTicket);
        document.domainStory.businessObjects.push({
            id: "connection_9999",
            type: "domainStory:activity",
            name: "points nowhere",
            number: 3,
            source: "shape_1001",
            target: "shape_0000",
            waypoints: [
                { x: 0, y: 0 },
                { x: 10, y: 10 },
            ],
        });

        const result = await modeler.importText(JSON.stringify(document));

        expect(result.warnings).toEqual([
            "Dropped the connection connection_9999: its source or target is not in the story document.",
        ]);
        expect(modeler.exportText()).not.toContain("connection_9999");
    });

    it("warns that an EGN 1.5.0 story document was migrated", async () => {
        const modeler = mountClient();

        const result = await modeler.importText(
            JSON.stringify(importFixture("dst_export_version_1_5_0.json")),
        );

        expect(result.warnings).toEqual([
            "Migrated the story document from EGN 1.5.0 to EGN 4.0.0.",
        ]);
        expect(JSON.parse(modeler.exportText()).domainStory.version).toBe(
            "4.0.0",
        );
    });

    it("names no migration for an EGN 4.0.0 story under a legacy dst key", async () => {
        const modeler = mountClient();
        const { iconSet, domainStory } = JSON.parse(buyingACinemaTicket);

        const result = await modeler.importText(
            JSON.stringify({ domain: iconSet, dst: domainStory }),
        );

        expect(result.warnings).toEqual([]);
    });

    it("names the version the import read when legacy elements state two", async () => {
        const modeler = mountClient();
        const legacy = {
            domain: { name: "default", actors: {}, workObjects: {} },
            dst: [{ info: "" }, { version: "1.5.0" }, { version: "2.2.0" }],
        };

        const result = await modeler.importText(JSON.stringify(legacy));

        expect(result.warnings).toEqual([
            "Migrated the story document from EGN 2.2.0 to EGN 4.0.0.",
        ]);
    });

    it("clearing the undo history is no content change", () => {
        const commandStacks: CommandStack[] = [];
        const modeler = mountClient({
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
        let contentChanges = 0;
        modeler.onContentChanged(() => {
            contentChanges += 1;
        });

        commandStacks.forEach((commandStack) => commandStack.clear());

        expect(commandStacks).toHaveLength(1);
        expect(contentChanges).toBe(0);
    });

    describe("an icon-set edit (ADR ICO-6)", () => {
        const ROBOT =
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-artwork="robot"><rect x="4" y="4" width="16" height="16"/></svg>';

        /** A client showing the cinema story, and the icon port of its editor session. */
        async function clientWithIconPort(): Promise<{
            modeler: CollaborativeModeler;
            iconPort: DiagramJsIconAdapter;
        }> {
            const injectors: Injector[] = [];
            const modeler = mountClient({
                additionalModules: [
                    {
                        __init__: ["sessionProbe"],
                        sessionProbe: [
                            "factory",
                            [
                                "injector",
                                (injector: Injector) => {
                                    injectors.push(injector);
                                    return {};
                                },
                            ],
                        ],
                    },
                ],
            });
            await modeler.importText(buyingACinemaTicket);
            // The import's session is the newest one.
            const session = injectors[injectors.length - 1]!;
            const iconPort = new DiagramJsIconAdapter({
                get: <T>(service: string) => session.get<T>(service),
            } as unknown as Diagram);
            iconPorts.push(iconPort);
            return { modeler, iconPort };
        }

        const iconPorts: DiagramJsIconAdapter[] = [];

        afterEach(() => {
            iconPorts.splice(0).forEach((iconPort) => iconPort.destroy());
        });

        it("that changes the story document is a content change, delivered at once with the export already updated", async () => {
            const { modeler, iconPort } = await clientWithIconPort();
            const exportsAtDelivery: string[] = [];
            modeler.onContentChanged(() => {
                exportsAtDelivery.push(modeler.exportText());
            });

            iconPort.addIcon("actor", "Robot", ROBOT);

            expect(exportsAtDelivery).toHaveLength(1);
            expect(
                Object.keys(JSON.parse(exportsAtDelivery[0]!).iconSet.actors),
            ).toContain("Robot");
        });

        it("that leaves the story document unchanged is no content change", async () => {
            const { modeler, iconPort } = await clientWithIconPort();
            const before = modeler.exportText();
            let contentChanges = 0;
            modeler.onContentChanged(() => {
                contentChanges += 1;
            });

            iconPort.setIconOrder(
                "actor",
                iconPort.getIconConfiguration().selected.actor,
            );

            expect(contentChanges).toBe(0);
            expect(modeler.exportText()).toBe(before);
        });
    });

    it("mounts into an HTML element of another window", async () => {
        const frame = document.createElement("iframe");
        document.body.appendChild(frame);
        const frameDocument = frame.contentDocument!;
        const host = frameDocument.createElement("div");
        Object.assign(host.style, { width: "800px", height: "600px" });
        frameDocument.body.appendChild(host);
        const modeler = createCollaborativeModeler();

        try {
            modeler.attachTo(host);
            await modeler.importText(buyingACinemaTicket);

            expect(JSON.parse(modeler.exportText()).domainStory.title).toBe(
                JSON.parse(buyingACinemaTicket).domainStory.title,
            );
        } finally {
            modeler.destroy();
            frame.remove();
        }
    });

    it("mounts only into an HTML element", () => {
        const modeler = createCollaborativeModeler();
        const svgHost = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg",
        );

        expect(() => modeler.attachTo(svgHost)).toThrow(
            new TypeError(
                "The collaborative client mounts into an HTML element",
            ),
        );
    });
});
