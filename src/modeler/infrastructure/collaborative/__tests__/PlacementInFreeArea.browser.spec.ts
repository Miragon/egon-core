import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type {
    CollaborativeModelerOptions,
    ElementBounds,
} from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import type { Injector } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clickWithoutPointer } from "../../../../__tests__/helpers/pointer";
import { swapOnNextImport } from "../../../../__tests__/helpers/swapOnNextImport";
import { windowErrors } from "../../../../__tests__/helpers/windowErrors";
import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
    type CollaborativeClientWithExtensions,
} from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * Browser tier (ADR TST-2): a click on the drawn palette places an element
 * on a real canvas, and where the host's free area lies in it depends on the
 * canvas's size and view. The client mounts through its production factory,
 * as a contract host mounts it.
 */

const VIEW = { x: 1000, y: 2000, width: 2000, height: 1600 };

interface Mounted {
    readonly modeler: CollaborativeClientWithExtensions;
    readonly host: HTMLElement;
    readonly sessions: Injector[];
}

const mounted: Mounted[] = [];

/**
 * A client on a canvas of 1000 × 800 px at half scale, so a px is two
 * diagram units, far from the imported story.
 */
async function mountClient(
    options: CollaborativeClientOptions = {},
): Promise<Mounted> {
    const sessions: Injector[] = [];
    function recordSession(injector: Injector, eventBus: EventBus): void {
        sessions.push(injector);
        eventBus.on("diagram.destroy", () => {
            sessions.splice(sessions.indexOf(injector), 1);
        });
    }
    recordSession.$inject = ["injector", "eventBus"];
    const modeler = createCollaborativeModeler({
        fitOnImport: false,
        ...options,
        additionalModules: [{ __init__: [recordSession] }],
    });
    const host = attachedHost(1000, 800);
    modeler.attachTo(host);
    const client = { modeler, host, sessions };
    mounted.push(client);
    await modeler.importText(buyingACinemaTicket);
    modeler.setViewState(VIEW);
    return client;
}

afterEach(() => {
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

/** Clicks an actor's entry without a pointer and gives the placed element's id. */
function placeActor({ modeler, host }: Mounted): string {
    const before = new Set(modeler.elements.list().map(({ id }) => id));
    clickWithoutPointer(
        host.querySelector('.djs-palette [data-action^="domainStory-actor"]')!,
    );
    const placed = modeler.elements
        .list()
        .map(({ id }) => id)
        .filter((id) => !before.has(id));
    expect(placed).toHaveLength(1);
    return placed[0]!;
}

function centreOfElement({ modeler }: Mounted, id: string) {
    const { x, y, width, height } = modeler.elements.bounds(
        id,
    ) as ElementBounds;
    return { x: x + width / 2, y: y + height / 2 };
}

/** Elements lie on whole diagram units, so a centre may be half a unit off. */
function expectCentredAt(
    client: Mounted,
    id: string,
    x: number,
    y: number,
): void {
    const centre = centreOfElement(client, id);
    expect(Math.abs(centre.x - x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(centre.y - y)).toBeLessThanOrEqual(0.5);
}

const INSETS = { top: 100, right: 100, bottom: 300, left: 300 };

const FREE_AREAS: [
    string,
    CollaborativeModelerOptions["freeArea"],
    { x: number; y: number },
][] = [
    [
        "the host's own centre",
        { center: () => ({ x: 1500, y: 2100 }) },
        { x: 1500, y: 2100 },
    ],
    [
        // Free px: x 300..900, y 100..500, so the centre (600, 300).
        "the centre of the rectangle its insets leave",
        { insets: () => INSETS },
        { x: 2200, y: 2600 },
    ],
    [
        "the centre of the canvas without a free area",
        undefined,
        { x: 2000, y: 2800 },
    ],
];

describe("an element placed without a pointer", () => {
    it.each(FREE_AREAS)(
        "goes to %s, selected, with its label editor open, and one undo removes it",
        async (_case, freeArea, centre) => {
            const client = await mountClient({ freeArea });
            const { modeler, host } = client;
            const before = modeler.exportText();
            let contentChanges = 0;
            modeler.onContentChanged(() => (contentChanges += 1));

            const placed = placeActor(client);

            expectCentredAt(client, placed, centre.x, centre.y);
            expect(modeler.elements.selection()).toEqual([placed]);
            const editor = host.querySelector(".djs-direct-editing-content")!;
            await vi.waitFor(() => expect(document.activeElement).toBe(editor));
            expect(contentChanges).toBe(1);

            client.sessions[0]!.get<CommandStack>("commandStack").undo();

            expect(modeler.exportText()).toBe(before);
            expect(contentChanges).toBe(2);
        },
    );

    it.each(FREE_AREAS)(
        "goes one step down and right of the first, which went to %s",
        async (_case, freeArea) => {
            const client = await mountClient({ freeArea });
            const first = centreOfElement(client, placeActor(client));

            const second = centreOfElement(client, placeActor(client));

            expect(second).toEqual({ x: first.x + 20, y: first.y + 20 });
        },
    );

    it("goes where the host's chrome leaves the canvas free at that moment", async () => {
        let insets = { top: 0, right: 0, bottom: 0, left: 0 };
        const client = await mountClient({
            freeArea: { insets: () => insets },
        });

        insets = INSETS;

        expectCentredAt(client, placeActor(client), 2200, 2600);
    });

    it.each([
        ["none for now", undefined],
        ["not a number", { x: Number.NaN, y: 2100 }],
        ["outside the canvas", { x: 10, y: 10 }],
    ])(
        "goes to the centre of the canvas when the host's centre is %s",
        async (_case, center) => {
            const client = await mountClient({
                freeArea: { center: () => center },
            });

            expectCentredAt(client, placeActor(client), 2000, 2800);
        },
    );

    it.each([
        ["center", { center: failingChrome }],
        ["insets", { insets: failingChrome }],
    ] as [string, CollaborativeModelerOptions["freeArea"]][])(
        "goes to the centre of the canvas when the host's %s function throws, and the error is reported",
        async (_case, freeArea) => {
            const client = await mountClient({ freeArea });
            const reported = windowErrors();

            try {
                expectCentredAt(client, placeActor(client), 2000, 2800);
            } finally {
                reported.stop();
            }

            expect(reported.errors).toEqual(["Error: the chrome is gone"]);
        },
    );

    it("goes to the free area in the session an import promoted, too", async () => {
        const client = await mountClient({
            freeArea: { center: () => ({ x: 1500, y: 2100 }) },
        });
        const [first] = client.sessions;
        const reported = windowErrors();
        swapOnNextImport(first!.get<CommandStack>("commandStack"));
        await client.modeler.importText(buyingACinemaTicket);
        reported.stop();
        expect(client.sessions).toHaveLength(1);
        expect(client.sessions[0]).not.toBe(first);

        expectCentredAt(client, placeActor(client), 1500, 2100);
    });

    it("is no gesture", async () => {
        const client = await mountClient();
        const reported: boolean[] = [];
        client.modeler.interaction.onChange((active) => reported.push(active));

        placeActor(client);

        expect(reported).toEqual([]);
        expect(client.modeler.interaction.active()).toBe(false);
    });

    it("is finished before an import the host requests from the free area, which may swap the session", async () => {
        let importing: Promise<unknown> | undefined;
        let importFromFreeArea = false;
        const client = await mountClient({
            freeArea: {
                center: () => {
                    if (importFromFreeArea) {
                        importing =
                            client.modeler.importText(buyingACinemaTicket);
                    }
                    return { x: 1500, y: 2100 };
                },
            },
        });
        const [first] = client.sessions;
        const elementCount = client.modeler.elements.list().length;
        const reported = windowErrors();
        swapOnNextImport(first!.get<CommandStack>("commandStack"));
        importFromFreeArea = true;

        const placed = placeActor(client);
        expect(client.sessions[0]).toBe(first);
        expectCentredAt(client, placed, 1500, 2100);
        await importing;

        reported.stop();
        expect(client.sessions[0]).not.toBe(first);
        expect(client.modeler.elements.list()).toHaveLength(elementCount);
        expect(reported.errors).toEqual([]);
    });

    it.each(["the free area", "the content change"])(
        "lets nothing escape when the host destroys the client from %s",
        async (from) => {
            const client = await mountClient({
                freeArea: {
                    center: () => {
                        if (from === "the free area") client.modeler.destroy();
                        return { x: 1500, y: 2100 };
                    },
                },
            });
            client.modeler.onContentChanged(() => client.modeler.destroy());
            const reported = windowErrors();

            clickWithoutPointer(
                client.host.querySelector(
                    '.djs-palette [data-action^="domainStory-actor"]',
                )!,
            );
            await vi.waitFor(() =>
                expect(client.host.childElementCount).toBe(0),
            );

            reported.stop();
            expect(reported.errors).toEqual([]);
        },
    );
});

function failingChrome(): never {
    throw new Error("the chrome is gone");
}
