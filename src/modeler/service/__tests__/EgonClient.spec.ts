import { describe, expect, it, vi } from "vitest";

import {
    EgonClient,
    type EgonClientPorts,
    type EgonEventName,
} from "../EgonClient";
import type { EgonClientConfig } from "../EgonClientConfig";
import type { ColorPickerProvider } from "../ColorPickerProvider";
import type { IconSetData, ViewportData } from "../../domain";
import { aStory } from "../../../__tests__/builders/aStory";
import { FakeColorPickerBridge } from "../../../__tests__/fakes/FakeColorPickerBridge";
import { FakeIconPort } from "../../../__tests__/fakes/FakeIconPort";
import {
    FakeModelerPort,
    type FakeModelerEventName,
} from "../../../__tests__/fakes/FakeModelerPort";

/**
 * Unit tier: `EgonClient` is the service facade over `ModelerPort`,
 * `IconPort` and the internal color-picker bridge, so in-memory fakes
 * replace them and the specs assert what a host observes through the client
 * (ADR TST-5). By default the specs pass the ports a host test double
 * passes, without the bridge. The real adapters are covered by the browser
 * tier.
 */

interface FakePorts extends EgonClientPorts {
    modelerPort: FakeModelerPort;
    iconPort: FakeIconPort;
    colorPickerBridge?: FakeColorPickerBridge;
}

async function createClient<Ports extends FakePorts>(
    config: Partial<EgonClientConfig> = {},
    ports = {
        modelerPort: new FakeModelerPort(),
        iconPort: new FakeIconPort(),
    } as Ports,
): Promise<Ports & { client: EgonClient }> {
    const client = await EgonClient.create(
        {
            container: document.createElement("div"),
            colorPicker: false,
            ...config,
        },
        [],
        ports,
    );
    return { client, ...ports };
}

/** The ports of the diagram-js default: the modeler bridges its own picker. */
function portsWithBridge() {
    const modelerPort = new FakeModelerPort();
    return {
        modelerPort,
        iconPort: new FakeIconPort(),
        colorPickerBridge: new FakeColorPickerBridge(modelerPort),
    };
}

function failingCreate(
    config: Partial<EgonClientConfig>,
    ports: FakePorts,
): Promise<EgonClient> {
    return EgonClient.create(
        { container: document.createElement("div"), ...config },
        [],
        ports,
    );
}

function pendingProvider(
    result: Promise<string | null> = new Promise(() => {}),
) {
    return vi.fn<ColorPickerProvider>(() => ({ result, dispose: vi.fn() }));
}

/** A step that settles once the client's promise chain has run. */
function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

const BILLING = aStory()
    .titled("Billing")
    .actor("alice", { label: "Alice", at: { x: -50, y: 20 } })
    .workObject("invoice", { label: "Invoice", at: { x: 150, y: 20 } })
    .actor("bob", { label: "Bob", at: { x: 350, y: 20 } })
    .activity("alice", "invoice", { label: "sends", number: 1 })
    .activity("bob", "invoice", { label: "pays", number: 2 })
    .group(["alice"], { label: "Customer" })
    .toDocument({});

const VIEWPORT: ViewportData = { x: 10, y: 20, width: 800, height: 600 };

describe("EgonClient", () => {
    describe("creation", () => {
        it("shows the configured viewport", async () => {
            const { client } = await createClient({ viewport: VIEWPORT });

            expect(client.getViewport()).toEqual(VIEWPORT);
        });

        it("keeps the setup error and still destroys every port when a disposer throws", async () => {
            const modelerPort = new FakeModelerPort();
            const iconPort = new FakeIconPort();
            const setupError = new Error("viewport setup failed");
            modelerPort.failNext("setViewport", setupError);
            iconPort.failNext("destroy", new Error("icon cleanup failed"));

            await expect(
                failingCreate(
                    { viewport: VIEWPORT, colorPicker: false },
                    { modelerPort, iconPort },
                ),
            ).rejects.toBe(setupError);
            expect(iconPort.destroyCalls).toBe(1);
            expect(modelerPort.destroyCalls).toBe(1);
        });

        it("loads the configured icons before create resolves", async () => {
            const initialIconSet: IconSetData = {
                name: "initial",
                actors: { Person: '<svg data-icon="person" />' },
                workObjects: { Document: '<svg data-icon="document" />' },
            };

            const { client } = await createClient({ initialIconSet });

            expect(client.getIcons()).toEqual({
                actors: { Person: '<svg data-icon="person" />' },
                workObjects: { Document: '<svg data-icon="document" />' },
            });
            expect(client.getIconConfiguration().name).toBe("initial");
        });

        it.each([undefined, false] as const)(
            "starts without icons when initialIconSet is %s",
            async (initialIconSet) => {
                const { client } = await createClient({ initialIconSet });

                expect(client.getIcons()).toEqual({
                    actors: {},
                    workObjects: {},
                });
            },
        );

        it("rejects and releases the ports and the color picker when the icons fail to load", async () => {
            const ports = portsWithBridge();
            const loadError = new Error("invalid starter pack");
            ports.iconPort.failNext("loadIcons", loadError);

            await expect(
                failingCreate(
                    {
                        colorPicker: pendingProvider(),
                        initialIconSet: { actors: { Person: "<svg/>" } },
                    },
                    ports,
                ),
            ).rejects.toBe(loadError);
            expect(ports.iconPort.destroyed).toBe(true);
            expect(ports.modelerPort.destroyed).toBe(true);
            expect(
                ports.colorPickerBridge.subscriberCount(
                    "colorPicker.requested",
                ),
            ).toBe(0);
            expect(
                ports.colorPickerBridge.subscriberCount("colorPicker.closed"),
            ).toBe(0);
        });
    });

    describe("color picker", () => {
        it("rolls back a half-installed color picker and every port", async () => {
            const ports = portsWithBridge();
            const setupError = new Error("closed listener failed");
            ports.colorPickerBridge.failNext("onColorPickerClosed", setupError);

            await expect(
                failingCreate({ colorPicker: pendingProvider() }, ports),
            ).rejects.toBe(setupError);
            expect(
                ports.colorPickerBridge.subscriberCount(
                    "colorPicker.requested",
                ),
            ).toBe(0);
            expect(ports.iconPort.destroyed).toBe(true);
            expect(ports.modelerPort.destroyed).toBe(true);
        });

        it("installs the built-in picker when none is configured", async () => {
            const { colorPickerBridge } = await createClient(
                { colorPicker: undefined },
                portsWithBridge(),
            );

            expect(
                colorPickerBridge.subscriberCount("colorPicker.requested"),
            ).toBe(1);
            expect(
                colorPickerBridge.subscriberCount("colorPicker.closed"),
            ).toBe(1);
        });

        it("paints the elements with the color a custom picker returns", async () => {
            const provider = pendingProvider(Promise.resolve("#123456"));
            const { client, colorPickerBridge } = await createClient(
                { colorPicker: provider },
                portsWithBridge(),
            );
            client.import(BILLING);

            colorPickerBridge.requestColor(["alice", "bob"], "#000000");
            await settle();

            const colors = client
                .export()
                .domainStory.businessObjects.map(
                    (record) =>
                        (record as { pickedColor?: string }).pickedColor,
                );
            expect(colors).toEqual([
                "#123456",
                undefined,
                "#123456",
                undefined,
                undefined,
                undefined,
            ]);
        });

        it("leaves color requests unanswered when the picker is disabled", async () => {
            const { colorPickerBridge } = await createClient(
                { colorPicker: false },
                portsWithBridge(),
            );

            const requestId = colorPickerBridge.requestColor(["alice"]);

            expect(
                colorPickerBridge.subscriberCount("colorPicker.requested"),
            ).toBe(0);
            // Still open: nothing confirmed or cancelled it.
            expect(colorPickerBridge.cancelColorPicker(requestId)).toBe(true);
        });

        it("stops answering color requests once destroyed", async () => {
            const { client, colorPickerBridge } = await createClient(
                { colorPicker: pendingProvider() },
                portsWithBridge(),
            );

            client.destroy();

            expect(
                colorPickerBridge.subscriberCount("colorPicker.requested"),
            ).toBe(0);
        });

        // A host test double implements only ModelerPort and IconPort. The
        // bridge is internal, so the picker setting must not make the client
        // reach for color-picker members the double does not have.
        it.each([
            ["the built-in picker", undefined],
            ["a custom picker", pendingProvider()],
        ])(
            "edits and releases a story on host ports without a color-picker bridge when %s is configured",
            async (_case, colorPicker) => {
                const { client, modelerPort } = await createClient({
                    colorPicker,
                });

                client.import(BILLING);
                const exported = client.export();
                client.destroy();

                expect(exported).toEqual(BILLING);
                expect(modelerPort.destroyed).toBe(true);
            },
        );
    });

    describe("story documents", () => {
        it("exports the story document it imported", async () => {
            const { client } = await createClient();

            client.import(BILLING);

            expect(client.export()).toEqual(BILLING);
        });

        it("keeps the previous story when an import is rejected", async () => {
            const { client, modelerPort } = await createClient();
            client.import(BILLING);
            modelerPort.failNext("import", new Error("not a story"));

            expect(() =>
                client.import(aStory().titled("other").toDocument({})),
            ).toThrow("not a story");
            expect(client.export()).toEqual(BILLING);
        });

        it("reports a repaired import before import returns", async () => {
            const { client, modelerPort } = await createClient();
            const repaired = vi.fn();
            client.on("import.repaired", repaired);
            modelerPort.repairNextImport({
                removedConnectionIds: ["activity_9"],
            });

            client.import(BILLING);

            expect(repaired).toHaveBeenCalledWith({
                removedConnectionIds: ["activity_9"],
            });
        });

        it("exports an SVG with the requested padding", async () => {
            const { client } = await createClient();
            client.import(aStory().actor("alice").toDocument({}));

            const svg = await client.exportSVG({ padding: 4 });

            expect({ width: svg.width, height: svg.height }).toEqual({
                width: 83,
                height: 83,
            });
        });

        it("exports a PNG at the requested scale", async () => {
            const { client } = await createClient();
            client.import(aStory().actor("alice").toDocument({}));

            const png = await client.exportPNG({ scale: 2, padding: 0 });

            expect({ width: png.width, height: png.height }).toEqual({
                width: 150,
                height: 150,
            });
        });

        it("cancels a running PNG export when its signal aborts", async () => {
            const { client } = await createClient();
            const controller = new AbortController();

            const png = client.exportPNG({ signal: controller.signal });
            controller.abort();

            await expect(png).rejects.toMatchObject({ name: "AbortError" });
        });

        it("does not start a PNG export whose signal already aborted", async () => {
            const { client } = await createClient();

            await expect(
                client.exportPNG({ signal: AbortSignal.abort() }),
            ).rejects.toMatchObject({ name: "AbortError" });
        });
    });

    describe("host events", () => {
        const modelerEvents: {
            event: EgonEventName & FakeModelerEventName;
            payload: unknown[];
        }[] = [
            { event: "story.changed", payload: [] },
            { event: "viewport.changed", payload: [VIEWPORT] },
            {
                event: "import.repaired",
                payload: [{ removedConnectionIds: ["activity_1"] }],
            },
            {
                event: "labels.changed",
                payload: [{ activities: [], workObjects: [] }],
            },
            {
                event: "replay.changed",
                payload: [
                    {
                        active: false,
                        stepIndex: null,
                        stepCount: 0,
                        sequenceNumber: null,
                        hasGroups: false,
                        showGroups: false,
                    },
                ],
            },
        ];

        it.each(modelerEvents)(
            "delivers $event until the callback is removed",
            async ({ event, payload }) => {
                const { client, modelerPort } = await createClient();
                const callback = vi.fn();
                const emit = () =>
                    (
                        modelerPort.emit as (
                            name: string,
                            ...args: unknown[]
                        ) => void
                    )(event, ...payload);

                client.on(event, callback);
                emit();
                client.off(event, callback);
                emit();

                expect(callback.mock.calls).toEqual([payload]);
            },
        );

        it("delivers icons.changed until the callback is removed", async () => {
            const { client } = await createClient();
            const callback = vi.fn();

            client.on("icons.changed", callback);
            client.addIcon("actor", "Person", "<svg/>");
            client.off("icons.changed", callback);
            client.addIcon("actor", "Group", "<svg/>");

            expect(callback.mock.calls).toEqual([
                [{ actors: { Person: "<svg/>" }, workObjects: {} }],
            ]);
        });

        it("leaves no subscription after two on() calls and one off()", async () => {
            const { client, modelerPort } = await createClient();
            const callback = vi.fn();

            client.on("story.changed", callback);
            client.on("story.changed", callback);
            client.off("story.changed", callback);

            expect(modelerPort.subscriberCount("story.changed")).toBe(0);
        });

        // Names every object inherits, so an event lookup by key cannot
        // mistake them for events; and non-strings an untyped host may pass,
        // which a lookup by key would convert to a known name.
        const unknownEvents: unknown[] = [
            "unknown.event",
            "toString",
            "constructor",
            "__proto__",
            "hasOwnProperty",
            ["story.changed"],
            { toString: () => "story.changed" },
        ];

        it.each(
            (["on", "off"] as const).flatMap((method) =>
                unknownEvents.map((event) => ({ method, event })),
            ),
        )(
            "rejects the unknown event $event in $method without subscribing anything",
            async ({ method, event }) => {
                const { client, modelerPort, iconPort } = await createClient();
                const looseClient = client as unknown as Record<
                    "on" | "off",
                    (event: unknown, callback: () => void) => void
                >;

                expect(() => looseClient[method](event, vi.fn())).toThrow(
                    new TypeError(`Unknown Egon event: ${String(event)}`),
                );
                const subscriptions = modelerEvents.map(({ event }) =>
                    modelerPort.subscriberCount(event),
                );
                expect(subscriptions).toEqual([0, 0, 0, 0, 0]);
                expect(iconPort.subscriberCount("icons.changed")).toBe(0);
            },
        );
    });

    describe("viewport", () => {
        it("shows the viewport it is given", async () => {
            const { client } = await createClient();

            client.setViewport(VIEWPORT);

            expect(client.getViewport()).toEqual(VIEWPORT);
        });

        it("moves the story to the origin", async () => {
            const { client } = await createClient();
            client.import(BILLING);

            client.alignToOrigin();

            const [alice] = client.export().domainStory.businessObjects as {
                x: number;
                y: number;
            }[];
            expect({ x: alice.x, y: alice.y }).toEqual({ x: 40, y: 40 });
        });

        it("fits the aligned story into the view", async () => {
            const { client } = await createClient();
            client.import(
                aStory()
                    .actor("alice", { at: { x: -50, y: 20 } })
                    .toDocument({}),
            );

            client.fitToScreen();

            expect(client.getViewport()).toEqual({
                x: 0,
                y: 0,
                width: 75,
                height: 75,
            });
        });
    });

    describe("icons", () => {
        it("adds and removes icons of the icon set", async () => {
            const { client } = await createClient();
            client.loadIcons({ actors: { Person: "<svg/>" } });

            client.addIcon("workObject", "Document", "<svg id='d'/>");
            client.removeIcon("actor", "Person");

            expect(client.hasIcon("actor", "Person")).toBe(false);
            expect(client.hasIcon("workObject", "Document")).toBe(true);
            expect(client.getIcons()).toEqual({
                actors: {},
                workObjects: { Document: "<svg id='d'/>" },
            });
        });

        it("keeps a new icon order in the icon configuration", async () => {
            const { client } = await createClient();
            client.loadIcons({
                name: "office",
                actors: { Person: "<svg/>", Group: "<svg/>" },
            });

            client.setIconOrder("actor", ["Group", "Person"]);

            expect(client.getIconConfiguration().selected.actor).toEqual([
                "Group",
                "Person",
            ]);
        });
    });

    describe("label dictionary", () => {
        it("lists the labels of activities and work objects", async () => {
            const { client } = await createClient();
            client.import(BILLING);

            expect(client.getLabelDictionary()).toEqual({
                activities: [
                    { label: "pays", originalLabel: "pays" },
                    { label: "sends", originalLabel: "sends" },
                ],
                workObjects: [{ label: "Invoice", originalLabel: "Invoice" }],
            });
        });

        it("renames a label on every activity that carries it", async () => {
            const { client } = await createClient();
            client.import(BILLING);

            const renamed = client.renameLabels([
                {
                    category: "activity",
                    originalLabel: "sends",
                    label: "submits",
                },
            ]);

            expect(renamed).toEqual(["activity_1"]);
            expect(client.getLabelDictionary().activities).toEqual([
                { label: "pays", originalLabel: "pays" },
                { label: "submits", originalLabel: "submits" },
            ]);
        });
    });

    describe("replay", () => {
        it("tells the story one replay step at a time", async () => {
            const { client } = await createClient();
            client.import(BILLING);

            expect(client.getReplayState().active).toBe(false);
            expect(client.startReplay({ showGroups: true })).toEqual({
                active: true,
                stepIndex: 0,
                stepCount: 2,
                sequenceNumber: 1,
                hasGroups: true,
                showGroups: true,
            });
            expect(client.nextReplayStep()).toMatchObject({
                stepIndex: 1,
                sequenceNumber: 2,
            });
            expect(client.previousReplayStep().stepIndex).toBe(0);
            expect(client.seekReplayStep(1).stepIndex).toBe(1);
            expect(client.setReplayShowGroups(false).showGroups).toBe(false);
            expect(client.stopReplay()).toEqual({
                active: false,
                stepIndex: null,
                stepCount: 0,
                sequenceNumber: null,
                hasGroups: false,
                showGroups: false,
            });
        });
    });

    describe("lifecycle", () => {
        it("destroys both ports once, however often it is destroyed", async () => {
            const { client, modelerPort, iconPort } = await createClient();

            client.destroy();
            client.destroy();

            expect(iconPort.destroyCalls).toBe(1);
            expect(modelerPort.destroyCalls).toBe(1);
        });

        // The order is the contract: the modeler port tears down the injector
        // the icon port still reads while it unsubscribes.
        it("destroys the icon port before the modeler port", async () => {
            const { client, modelerPort, iconPort } = await createClient();
            const iconDestroy = vi.spyOn(iconPort, "destroy");
            const modelerDestroy = vi.spyOn(modelerPort, "destroy");

            client.destroy();

            expect(iconDestroy.mock.invocationCallOrder[0]).toBeLessThan(
                modelerDestroy.mock.invocationCallOrder[0],
            );
        });

        it("still destroys the modeler port when the icon port fails to", async () => {
            const { client, modelerPort, iconPort } = await createClient();
            iconPort.failNext("destroy", new Error("icon cleanup failed"));

            expect(() => client.destroy()).not.toThrow();
            expect(modelerPort.destroyed).toBe(true);
        });

        const SYNCHRONOUS_CALLS: [string, (client: EgonClient) => unknown][] = [
            ["import", (client) => client.import(BILLING)],
            ["export", (client) => client.export()],
            ["on", (client) => client.on("story.changed", () => {})],
            ["off", (client) => client.off("story.changed", () => {})],
            ["getViewport", (client) => client.getViewport()],
            ["setViewport", (client) => client.setViewport(VIEWPORT)],
            ["alignToOrigin", (client) => client.alignToOrigin()],
            ["fitToScreen", (client) => client.fitToScreen()],
            ["loadIcons", (client) => client.loadIcons({ actors: {} })],
            ["addIcon", (client) => client.addIcon("actor", "Pilot", "<svg/>")],
            ["removeIcon", (client) => client.removeIcon("actor", "Pilot")],
            ["getIcons", (client) => client.getIcons()],
            ["hasIcon", (client) => client.hasIcon("actor", "Pilot")],
            ["getIconConfiguration", (client) => client.getIconConfiguration()],
            ["setIconOrder", (client) => client.setIconOrder("actor", [])],
            ["getLabelDictionary", (client) => client.getLabelDictionary()],
            [
                "renameLabels",
                (client) =>
                    client.renameLabels([
                        {
                            category: "activity",
                            originalLabel: "sends",
                            label: "mails",
                        },
                    ]),
            ],
            ["getReplayState", (client) => client.getReplayState()],
            ["startReplay", (client) => client.startReplay()],
            ["stopReplay", (client) => client.stopReplay()],
            ["nextReplayStep", (client) => client.nextReplayStep()],
            ["previousReplayStep", (client) => client.previousReplayStep()],
            ["seekReplayStep", (client) => client.seekReplayStep(0)],
            [
                "setReplayShowGroups",
                (client) => client.setReplayShowGroups(true),
            ],
        ];

        it.each(SYNCHRONOUS_CALLS)(
            "throws from %s once destroyed",
            async (_method, call) => {
                const { client } = await createClient();
                client.destroy();

                expect(() => call(client)).toThrow(
                    new Error("EgonClient has been destroyed"),
                );
            },
        );

        it.each([
            ["exportSVG", (client: EgonClient) => client.exportSVG()],
            ["exportPNG", (client: EgonClient) => client.exportPNG()],
        ])("rejects %s once destroyed", async (_method, call) => {
            const { client } = await createClient();
            client.destroy();

            await expect(call(client)).rejects.toThrow(
                new Error("EgonClient has been destroyed"),
            );
        });

        it("leaves the destroyed ports untouched by a later call", async () => {
            const { client, modelerPort, iconPort } = await createClient();
            client.import(BILLING);
            const exported = modelerPort.export();
            const icons = iconPort.getIcons();
            client.destroy();

            expect(() => client.import(aStory().toDocument({}))).toThrow();
            expect(() => client.loadIcons({ actors: {} })).toThrow();

            expect(modelerPort.export()).toEqual(exported);
            expect(iconPort.getIcons()).toEqual(icons);
        });
    });
});
