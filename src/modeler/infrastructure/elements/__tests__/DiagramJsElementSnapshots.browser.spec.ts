import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type DirectEditing from "diagram-js-direct-editing/lib/DirectEditing";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import type { DiagramJsElementSnapshots } from "../DiagramJsElementSnapshots";
import type { CanvasViewport } from "../../viewport/CanvasViewport";
import buyingACinemaTicket from "../../collaborative/__tests__/fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "../../collaborative/__tests__/fixtures/filing-an-invoice.egn?raw";

/**
 * What one editor session tells the domain about the items on its canvas,
 * its selection and its drawn content, and how it reveals an element.
 * Browser tier (ADR TST-2): every case imports a story into a real canvas,
 * and the boxes, the selection and the view come from diagram-js's own
 * layout.
 */

interface ViewBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

let diagram: TestDiagram | undefined;

afterEach(async () => {
    await userEvent.cleanup();
    diagram?.cleanup();
    diagram = undefined;
});

async function storyOn(
    text: string,
    { hidden = false }: { hidden?: boolean } = {},
): Promise<TestDiagram> {
    const container = document.createElement("div");
    Object.assign(container.style, { width: "800px", height: "600px" });
    if (hidden) container.style.display = "none";
    document.body.appendChild(container);
    const created = await createTestDiagram({}, [], container);
    diagram = {
        ...created,
        cleanup: () => {
            created.cleanup();
            container.remove();
        },
    };
    diagram.client.import(JSON.parse(text) as DomainStoryDocument);
    return diagram;
}

/** The story with an accountant filing a receipt as the second sentence, below the first. */
function withASecondSentence(text: string): string {
    const document = JSON.parse(text) as {
        domainStory: { businessObjects: unknown[] };
    };
    document.domainStory.businessObjects.push(
        {
            id: "connection_4002",
            type: "domainStory:activity",
            name: "files",
            number: 2,
            source: "shape_3003",
            target: "shape_3004",
            waypoints: [
                { x: 275, y: 438 },
                { x: 450, y: 438 },
            ],
        },
        {
            id: "shape_3003",
            type: "domainStory:actorPerson",
            name: "Accountant",
            x: 200,
            y: 400,
        },
        {
            id: "shape_3004",
            type: "domainStory:workObjectDocument",
            name: "Receipt",
            x: 450,
            y: 400,
        },
    );
    return JSON.stringify(document);
}

/** The story with the clerk's label wrapped over several lines below the icon. */
function withALongClerkLabel(text: string): string {
    const document = JSON.parse(text) as {
        domainStory: { businessObjects: { id: string; name?: string }[] };
    };
    document.domainStory.businessObjects.find(
        ({ id }) => id === "shape_3001",
    )!.name =
        "Senior clerk of the accounts payable department who files every incoming invoice";
    return JSON.stringify(document);
}

function bottomOf(box: ViewBox): number {
    return box.y + box.height;
}

function snapshotsOf(story: TestDiagram): DiagramJsElementSnapshots {
    return story.services.get<DiagramJsElementSnapshots>(
        "domainStoryElementSnapshots",
    );
}

function selectedIds(story: TestDiagram): string[] {
    return story.services
        .get<Selection>("selection")
        .get()
        .map(({ id }) => id);
}

function hitTarget(story: TestDiagram, elementId: string): SVGElement {
    return story.container.querySelector(
        `[data-element-id="${elementId}"] .djs-hit`,
    )!;
}

function labelEditor(story: TestDiagram): HTMLElement | null {
    return story.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    );
}

async function openLabelEditor(
    story: TestDiagram,
    elementId: string,
    typed: string,
): Promise<void> {
    await userEvent.dblClick(hitTarget(story, elementId), {
        force: true,
    } as never);
    await expect.poll(() => labelEditor(story)).not.toBeNull();
    await userEvent.fill(labelEditor(story)!, typed);
}

function shows(view: ViewBox, box: ViewBox): boolean {
    return (
        box.x >= view.x &&
        box.y >= view.y &&
        box.x + box.width <= view.x + view.width &&
        box.y + box.height <= view.y + view.height
    );
}

describe("the items on a session's canvas", () => {
    it("gives every element of the story by its id, and not the canvas root", async () => {
        const story = await storyOn(buyingACinemaTicket);

        const ids = snapshotsOf(story)
            .canvasItemSnapshots()
            .map(({ id }) => id);

        expect(ids.sort()).toEqual([
            "connection_2001",
            "connection_2002",
            "connection_2003",
            "shape_1001",
            "shape_1002",
            "shape_1003",
            "shape_1004",
            "shape_1005",
        ]);
    });

    it("gives an actor with its label and its box", async () => {
        const story = await storyOn(buyingACinemaTicket);

        expect(snapshotsOf(story).canvasItemSnapshot("shape_1001")).toEqual({
            id: "shape_1001",
            type: "domainStory:actorPerson",
            name: "Moviegoer",
            text: undefined,
            box: { x: 100, y: 100, width: 75, height: 75 },
        });
    });

    it("gives an annotation with its text and a group with its own size", async () => {
        const story = await storyOn(buyingACinemaTicket);
        const snapshots = snapshotsOf(story);

        expect(snapshots.canvasItemSnapshot("shape_1004")).toMatchObject({
            text: "Pays by card",
            box: { x: 80, y: 420, width: 120, height: 40 },
        });
        expect(snapshots.canvasItemSnapshot("shape_1005")).toMatchObject({
            name: "Box office",
            box: { x: 420, y: 40, width: 220, height: 180 },
        });
    });

    it("gives an activity and an annotation link with their waypoints and no box", async () => {
        const story = await storyOn(buyingACinemaTicket);
        const snapshots = snapshotsOf(story);

        expect(snapshots.canvasItemSnapshot("connection_2001")).toEqual({
            id: "connection_2001",
            type: "domainStory:activity",
            name: "buys a ticket from",
            text: undefined,
            waypoints: [
                { x: 175, y: 138 },
                { x: 500, y: 138 },
            ],
        });
        expect(snapshots.canvasItemSnapshot("connection_2003")).toMatchObject({
            type: "domainStory:connection",
            waypoints: [
                { x: 140, y: 420 },
                { x: 137, y: 175 },
            ],
        });
    });

    it("gives nothing for an id the canvas does not hold", async () => {
        const story = await storyOn(buyingACinemaTicket);

        expect(
            snapshotsOf(story).canvasItemSnapshot("shape_9999"),
        ).toBeUndefined();
    });

    it("reads the live canvas: a moved element has its new box at once", async () => {
        const story = await storyOn(filingAnInvoice);
        const registry = story.services.get<ElementRegistry>("elementRegistry");

        story.services
            .get<Modeling>("modeling")
            .moveElements([registry.get("shape_3001") as Shape], {
                x: 30,
                y: -20,
            });

        expect(
            snapshotsOf(story).canvasItemSnapshot("shape_3001")?.box,
        ).toEqual({ x: 230, y: 130, width: 75, height: 75 });
    });
});

describe("the selection of a session's canvas", () => {
    it("gives the selected items in the order they were selected", async () => {
        const story = await storyOn(buyingACinemaTicket);
        const registry = story.services.get<ElementRegistry>("elementRegistry");

        story.services
            .get<Selection>("selection")
            .select([registry.get("shape_1003")!, registry.get("shape_1001")!]);

        expect(
            snapshotsOf(story)
                .selectedCanvasItemSnapshots()
                .map(({ id }) => id),
        ).toEqual(["shape_1003", "shape_1001"]);
    });

    it("reports a change of the selection inside the delete that makes it, before the delete has finished", async () => {
        const story = await storyOn(buyingACinemaTicket);
        const registry = story.services.get<ElementRegistry>("elementRegistry");
        const ticket = registry.get("shape_1003") as Shape;
        story.services.get<Selection>("selection").select(ticket);
        const heard: string[] = [];
        snapshotsOf(story).onSelectionChanged(() =>
            heard.push(`selection ${selectedIds(story).length}`),
        );
        story.services
            .get<EventBus>("eventBus")
            .on("commandStack.changed", () => {
                heard.push("commandStack.changed");
            });

        story.services.get<Modeling>("modeling").removeElements([ticket]);

        expect(heard[0]).toBe("selection 0");
        expect(heard).toContain("commandStack.changed");
    });

    it("stops reporting to a listener once it unsubscribed", async () => {
        const story = await storyOn(buyingACinemaTicket);
        const registry = story.services.get<ElementRegistry>("elementRegistry");
        let calls = 0;
        const unsubscribe = snapshotsOf(story).onSelectionChanged(() => {
            calls += 1;
        });

        unsubscribe();
        story.services
            .get<Selection>("selection")
            .select(registry.get("shape_1001")!);

        expect(calls).toBe(0);
    });
});

describe("revealing an element", () => {
    it("selects the element and moves the view onto it", async () => {
        const story = await storyOn(buyingACinemaTicket);
        story.client.setViewport({ x: 1000, y: 1000, width: 400, height: 300 });

        snapshotsOf(story).reveal("shape_1003");

        expect(selectedIds(story)).toEqual(["shape_1003"]);
        expect(
            shows(story.client.getViewport(), {
                x: 300,
                y: 300,
                width: 75,
                height: 75,
            }),
        ).toBe(true);
    });

    it("leaves the view where it is when it shows the element already", async () => {
        const story = await storyOn(buyingACinemaTicket);
        story.client.setViewport({ x: 0, y: 0, width: 800, height: 600 });

        snapshotsOf(story).reveal("shape_1003");

        expect(story.client.getViewport()).toEqual({
            x: 0,
            y: 0,
            width: 800,
            height: 600,
        });
    });

    it("keeps an open label editor open with its typed input and changes nothing in the story", async () => {
        const story = await storyOn(buyingACinemaTicket);
        await openLabelEditor(story, "shape_1001", "Moviegoer at noon");
        story.client.setViewport({ x: 1000, y: 1000, width: 400, height: 300 });
        // Only what the reveal does may land in the window below.
        await story.events.flush();

        await story.events.none("story.changed", () =>
            snapshotsOf(story).reveal("shape_1003"),
        );

        expect(labelEditor(story)?.innerText).toBe("Moviegoer at noon");
        expect(selectedIds(story)).toEqual(["shape_1003"]);
        expect(
            (
                story.client.export().domainStory.businessObjects as {
                    id: string;
                    name?: string;
                }[]
            ).find(({ id }) => id === "shape_1001")?.name,
        ).toBe("Moviegoer");
    });

    it("only selects in a hidden host that never showed a view", async () => {
        const story = await storyOn(buyingACinemaTicket, { hidden: true });
        const before = story.client.getViewport();

        snapshotsOf(story).reveal("shape_1003");

        expect(selectedIds(story)).toEqual(["shape_1003"]);
        expect(story.client.getViewport()).toEqual(before);
    });

    it("only selects in a hidden host that keeps a view, which it shows unchanged once shown again", async () => {
        const story = await storyOn(buyingACinemaTicket);
        story.client.setViewport({ x: 1000, y: 1000, width: 400, height: 300 });
        story.container.style.display = "none";

        snapshotsOf(story).reveal("shape_1003");
        story.container.style.display = "";

        expect(selectedIds(story)).toEqual(["shape_1003"]);
        expect(story.client.getViewport()).toEqual({
            x: 1000,
            y: 1000,
            width: 400,
            height: 300,
        });
    });

    it("only selects in a hidden host that waits to fit, which fits once shown again", async () => {
        const story = await storyOn(buyingACinemaTicket);
        story.client.setViewport({ x: 1000, y: 1000, width: 400, height: 300 });
        story.container.style.display = "none";
        story.services.get<CanvasViewport>("domainStoryCanvasViewport").fit();

        snapshotsOf(story).reveal("shape_1003");
        story.container.style.display = "";

        expect(selectedIds(story)).toEqual(["shape_1003"]);
        // The story's elements span x 80 to 640 and y 40 to 460.
        expect(
            shows(story.client.getViewport(), {
                x: 80,
                y: 40,
                width: 560,
                height: 420,
            }),
        ).toBe(true);
    });

    it("does nothing for an id the canvas does not hold", async () => {
        const story = await storyOn(buyingACinemaTicket);
        story.client.setViewport({ x: 1000, y: 1000, width: 400, height: 300 });

        snapshotsOf(story).reveal("shape_9999");

        expect(selectedIds(story)).toEqual([]);
        expect(story.client.getViewport()).toEqual({
            x: 1000,
            y: 1000,
            width: 400,
            height: 300,
        });
    });
});

describe("the box of what the canvas draws", () => {
    it("covers an actor's label below its icon", async () => {
        const story = await storyOn(filingAnInvoice);

        const box = snapshotsOf(story).drawnContentBox()!;

        // The clerk's icon spans y 150 to 225; its label is drawn below.
        expect(box.y + box.height).toBeGreaterThan(225);
    });

    it("keeps the box it measured when the view is zoomed and scrolled, although a browser lays out a wrapped label differently at each zoom", async () => {
        const story = await storyOn(withALongClerkLabel(filingAnInvoice));
        const snapshots = snapshotsOf(story);
        const before = snapshots.drawnContentBox();

        story.client.setViewport({
            x: -300,
            y: 120,
            width: 8000,
            height: 6000,
        });
        const zoomedOut = snapshots.drawnContentBox();
        story.client.setViewport({ x: 150, y: 150, width: 200, height: 150 });
        const zoomedIn = snapshots.drawnContentBox();

        expect(before).toBeDefined();
        expect(zoomedOut).toEqual(before);
        expect(zoomedIn).toEqual(before);
    });

    it("covers a label again once the label editor that hid it is cancelled", async () => {
        const story = await storyOn(withALongClerkLabel(filingAnInvoice));
        const snapshots = snapshotsOf(story);
        await openLabelEditor(story, "shape_3001", "Clerk");
        const whileEditing = snapshots.drawnContentBox()!;

        story.services.get<DirectEditing>("directEditing").cancel();
        const afterCancel = snapshots.drawnContentBox()!;

        // The clerk's label wraps over several lines below its icon, lower
        // than anything else the story draws.
        expect(bottomOf(afterCancel)).toBeGreaterThan(
            bottomOf(whileEditing) + 20,
        );
    });

    it("follows a change of the story", async () => {
        const story = await storyOn(filingAnInvoice);
        const snapshots = snapshotsOf(story);
        const before = snapshots.drawnContentBox()!;
        const registry = story.services.get<ElementRegistry>("elementRegistry");

        story.services
            .get<Modeling>("modeling")
            .moveElements([registry.get("shape_3002") as Shape], {
                x: 100,
                y: 0,
            });

        expect(snapshots.drawnContentBox()!.width).toBeCloseTo(
            before.width + 100,
            0,
        );
    });

    it("leaves out an element the canvas does not show, and counts it again once it is shown", async () => {
        const story = await storyOn(withASecondSentence(filingAnInvoice));
        const snapshots = snapshotsOf(story);
        const registry = story.services.get<ElementRegistry>("elementRegistry");
        const secondSentence = [
            "connection_4002",
            "shape_3003",
            "shape_3004",
        ].map((id) => registry.getGraphics(id) as SVGGElement);
        // Hidden as diagram-js hides an element, with an inline display:
        // diagram-js writes `display: block` inline on every element, so no
        // stylesheet rule, the replay marker's included, can hide one.
        secondSentence.forEach((graphics) => {
            graphics.style.display = "none";
        });

        const whileHidden = snapshots.drawnContentBox()!;
        secondSentence.forEach((graphics) => {
            graphics.style.display = "block";
        });
        const onceShown = snapshots.drawnContentBox()!;

        // The second sentence starts at y 400, and its icons end at y 475.
        expect(whileHidden.y + whileHidden.height).toBeLessThan(400);
        expect(onceShown.y + onceShown.height).toBeGreaterThan(475);
    });

    it("is unknown in a hidden host, which measures nothing", async () => {
        const story = await storyOn(buyingACinemaTicket, { hidden: true });

        expect(snapshotsOf(story).drawnContentBox()).toBeUndefined();
    });
});
