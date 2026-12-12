import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Element, Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import { canvasEvent } from "../../../__tests__/helpers/canvasEvent";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../__tests__/helpers/testIconSet";
import { expectUndoRedoSymmetry } from "../../../__tests__/helpers/undoRedoSymmetry";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../../story/domain/elementTypes";
import type { ColorPickerProvider } from "../../service/ColorPickerProvider";
import type { DomainStoryModeling } from "../modeling/DomainStoryModeling";

/**
 * Undo and redo replay a user action exactly as the exported story document
 * shows it, for the user actions whose handlers write element records
 * themselves: paste, change of type, change of direction, the activity
 * popup, recoloring, removing a group, removing several elements at once and
 * the label editor. A record written outside the command would survive its
 * undo, be missing after its redo, or be missing from the story document a
 * host exports when the command stack reports the change. The user actions
 * that write the sequence number of an unnumbered activity run once more on
 * one without a `number` field, as older story documents have it.
 *
 * The user actions that change only where elements lie, their size, their
 * group or a connection's ends and points run too: the export projects
 * those from the canvas (ADR DOC-3), so no command writes them into an
 * element record.
 *
 * Browser tier (ADR TST-2): every case imports a story into a real canvas
 * and acts on it through diagram-js commands.
 */

const PICKED = "#8844cc";
const ACTIVITY: string = ElementTypes.ACTIVITY;

function records(
    document: DomainStoryDocument,
): readonly Record<string, unknown>[] {
    return document.domainStory.businessObjects as readonly Record<
        string,
        unknown
    >[];
}

/**
 * How the record of the unnumbered activity `goes` says that it carries no
 * sequence number: with `"number": null`, as the core writes it (ADR DOC-1),
 * or without a `number` field, as older story documents have it.
 */
type NoSequenceNumber = "null" | "no number field";

/**
 * Two sentences: alice writes the invoice (1), which goes on to bob, and bob
 * files the receipt (2). `billing` holds alice and the invoice; a note
 * annotates the invoice.
 */
function billingStory(
    noSequenceNumber: NoSequenceNumber = "null",
): DomainStoryDocument {
    return aStory()
        .titled("billing")
        .actor("alice", {
            icon: TEST_ICON_NAMES.person,
            label: "Alice",
            at: { x: 100, y: 100 },
            color: "#cc0000",
        })
        .workObject("invoice", {
            icon: TEST_ICON_NAMES.document,
            label: "Invoice",
            at: { x: 400, y: 100 },
        })
        .actor("bob", {
            icon: TEST_ICON_NAMES.person,
            label: "Bob",
            at: { x: 700, y: 100 },
        })
        .workObject("receipt", {
            icon: TEST_ICON_NAMES.document,
            label: "Receipt",
            at: { x: 700, y: 400 },
        })
        .activity("alice", "invoice", {
            id: "writes",
            label: "writes",
            number: 1,
        })
        .activity("invoice", "bob", {
            id: "goes",
            label: "to",
            ...(noSequenceNumber === "null" ? { number: null } : {}),
        })
        .activity("bob", "receipt", {
            id: "files",
            label: "files",
            number: 2,
        })
        .group(["alice", "invoice"], { id: "billing", label: "Billing" })
        .annotation("note", {
            text: "only on Mondays",
            annotates: "invoice",
            at: { x: 400, y: 400 },
        })
        .toDocument(TEST_ICON_SET);
}

/** Answers every color picker request at once with {@link PICKED}. */
function answeringPicker(): {
    provider: ColorPickerProvider;
    answered(): number;
} {
    let answered = 0;
    return {
        provider: () => ({
            result: Promise.resolve(PICKED),
            dispose: () => {
                answered++;
            },
        }),
        answered: () => answered,
    };
}

describe("undo and redo replay a user action on the exported story", () => {
    let diagram: TestDiagram | undefined;
    let picker: ReturnType<typeof answeringPicker>;

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
    });

    async function showBillingStory(
        noSequenceNumber: NoSequenceNumber = "null",
    ): Promise<TestDiagram> {
        picker = answeringPicker();
        diagram = await createTestDiagram({ colorPicker: picker.provider });
        diagram.client.import(billingStory(noSequenceNumber));
        return diagram;
    }

    function get<T>(token: string): T {
        return diagram!.services.get<T>(token);
    }

    function element(id: string): Element {
        const found = get<ElementRegistry>("elementRegistry").get(id);
        expect(found, `no element ${id} on the canvas`).toBeDefined();
        return found as Element;
    }

    function select(ids: readonly string[]): void {
        get<Selection>("selection").select(ids.map(element));
    }

    function padEntry(action: string): HTMLElement {
        const entry = diagram!.container.querySelector<HTMLElement>(
            `.djs-context-pad.open [data-action="${action}"]`,
        );
        expect(entry, `no context-pad entry ${action}`).not.toBeNull();
        return entry!;
    }

    function hitArea(id: string): HTMLElement {
        return diagram!.container.querySelector<HTMLElement>(
            `[data-element-id="${id}"] .djs-hit`,
        )!;
    }

    function symmetry(userAction: () => unknown) {
        return expectUndoRedoSymmetry(diagram!, userAction);
    }

    describe("paste", () => {
        /** Starts the paste interaction and drops it on free canvas. */
        function pasteByDrag(point: { x: number; y: number }): void {
            const canvas = get<Canvas>("canvas");
            const dragging = get<Dragging>("dragging");
            get<CopyPaste>("copyPaste").paste();
            dragging.hover({
                element: canvas.getRootElement(),
                gfx: canvas.getGraphics(canvas.getRootElement() as never),
            } as never);
            (dragging.move as (event: unknown) => void)(
                canvasEvent(canvas, point),
            );
            (dragging.end as () => void)();
        }

        it("of a sentence with a colored actor and an annotated work object", async () => {
            await showBillingStory();
            get<Dragging>("dragging").setOptions({ manual: true });
            get<CopyPaste>("copyPaste").copy(
                ["alice", "writes", "invoice", "note"].map(element) as never,
            );

            const { afterAction } = await symmetry(() =>
                pasteByDrag({ x: 300, y: 700 }),
            );

            // The four copied elements and the annotation link between two of them.
            expect(afterAction.domainStory.businessObjects).toHaveLength(
                billingStory().domainStory.businessObjects.length + 5,
            );
        });
    });

    function changeType(id: string, entryId: string): void {
        select([id]);
        padEntry("replace").click();
        const entry = diagram!.container.querySelector<HTMLElement>(
            `.djs-popup .entry[data-id="${entryId}"]`,
        );
        expect(entry, `no change-of-type entry ${entryId}`).not.toBeNull();
        entry!.click();
    }

    function changeDirection(id: string): void {
        select([id]);
        padEntry("changeDirection").click();
    }

    function popup(): HTMLElement | null {
        return diagram!.container.querySelector<HTMLElement>(
            "[data-numbering-popup]",
        );
    }

    function popupInput(name: string): HTMLInputElement {
        return popup()!.querySelector<HTMLInputElement>(
            `input[name="${name}"]`,
        )!;
    }

    async function openPopup(id: string): Promise<void> {
        await userEvent.dblClick(hitArea(id), { force: true } as never);
        await expect
            .poll(() => document.activeElement)
            .toBe(popupInput("label"));
    }

    describe("change of type", () => {
        it.each([
            {
                what: "an actor with an outgoing activity",
                id: "alice",
                entryId: "replace-with-actor-group",
            },
            {
                what: "a work object with an incoming and an outgoing activity",
                id: "invoice",
                entryId: "replace-with-workobject-folder",
            },
        ])("of $what", async ({ id, entryId }) => {
            await showBillingStory();

            await symmetry(() => changeType(id, entryId));
        });
    });

    describe("change of direction", () => {
        it.each([
            { what: "a numbered activity", id: "writes" },
            { what: "an unnumbered activity", id: "goes" },
        ])("of $what", async ({ id }) => {
            await showBillingStory();

            await symmetry(() => changeDirection(id));
        });
    });

    describe("the activity popup", () => {
        it("confirming a new label", async () => {
            await showBillingStory();
            await openPopup("writes");

            await symmetry(async () => {
                await userEvent.type(popupInput("label"), " down{Enter}");
                expect(popup()).toBeNull();
            });
        });

        it("confirming a new sequence number that moves another activity on", async () => {
            await showBillingStory();
            await openPopup("files");
            await userEvent.clear(popupInput("index"));

            const { afterAction } = await symmetry(async () => {
                await userEvent.type(popupInput("index"), "1{Enter}");
                expect(popup()).toBeNull();
            });

            expect(
                Object.fromEntries(
                    records(afterAction)
                        .filter((record) => record["type"] === ACTIVITY)
                        .map((record) => [record["id"], record["number"]]),
                ),
            ).toEqual({ writes: 2, goes: null, files: 1 });
        });
    });

    describe("on an unnumbered activity without a number field", () => {
        function goes(document: DomainStoryDocument): Record<string, unknown> {
            return records(document).find((record) => record["id"] === "goes")!;
        }

        it.each([
            {
                what: "a change of type of the work object it starts at",
                userAction: () =>
                    changeType("invoice", "replace-with-workobject-folder"),
            },
            {
                what: "a change of its direction, which numbers it",
                userAction: () => changeDirection("goes"),
            },
            {
                what: "a new label confirmed in the activity popup",
                prepare: () => openPopup("goes"),
                userAction: async () => {
                    await userEvent.type(popupInput("label"), " bob{Enter}");
                    expect(popup()).toBeNull();
                },
            },
        ])("$what", async ({ prepare, userAction }) => {
            await showBillingStory("no number field");
            await prepare?.();

            const { before } = await symmetry(userAction);

            // Import repair keeps the field missing, so undo has to as well.
            expect(goes(before)).not.toHaveProperty("number");
        });
    });

    describe("recoloring", () => {
        async function recolor(ids: readonly string[]): Promise<void> {
            select(ids);
            const answered = picker.answered() + 1;
            padEntry("colorChange").click();
            await vi.waitFor(() => expect(picker.answered()).toBe(answered));
        }

        it.each([
            { what: "a colored actor", ids: ["alice"] },
            {
                what: "an activity, an annotation, a group and a work object at once",
                ids: ["writes", "note", "billing", "receipt"],
            },
        ])("of $what", async ({ ids }) => {
            await showBillingStory();

            await symmetry(() => recolor(ids));
        });
    });

    describe("removing", () => {
        it("a group, which keeps its members", async () => {
            await showBillingStory();

            const { before, afterAction } = await symmetry(() => {
                select(["billing"]);
                padEntry("deleteGroup").click();
            });

            const ids = (document: DomainStoryDocument) =>
                records(document).map((record) => record["id"]);
            expect(ids(afterAction)).toEqual(
                ids(before).filter((id) => id !== "billing"),
            );
            // Its former members now lie on the canvas itself.
            for (const member of ["alice", "invoice"]) {
                expect(
                    records(before).find((record) => record["id"] === member),
                ).toHaveProperty("parent", "billing");
                expect(
                    records(afterAction).find(
                        (record) => record["id"] === member,
                    ),
                ).not.toHaveProperty("parent");
            }
        });

        it("an actor, an activity and an annotation at once", async () => {
            await showBillingStory();

            const { afterAction } = await symmetry(() => {
                select(["alice", "goes", "note"]);
                padEntry("delete").click();
            });

            // The activity alice starts and the annotation link go with them.
            expect(records(afterAction).map((record) => record["id"])).toEqual([
                "billing",
                "bob",
                "files",
                "invoice",
                "receipt",
            ]);
        });
    });

    describe("moving, resizing and reconnecting", () => {
        function modeling(): DomainStoryModeling {
            return get<DomainStoryModeling>("modeling");
        }

        function shape(id: string): Shape {
            return element(id) as Shape;
        }

        function connection(id: string): Connection {
            return element(id) as Connection;
        }

        function saved(
            document: DomainStoryDocument,
            id: string,
        ): Record<string, unknown> {
            return records(document).find((record) => record["id"] === id)!;
        }

        function centreOf(id: string): { x: number; y: number } {
            const { x, y, width, height } = shape(id);
            return { x: x + width / 2, y: y + height / 2 };
        }

        it("moving an actor, which its activities follow", async () => {
            await showBillingStory();
            const { x, y } = shape("bob");

            const { afterAction } = await symmetry(() =>
                modeling().moveElements([shape("bob")], { x: 40, y: 150 }),
            );

            expect(saved(afterAction, "bob")).toMatchObject({
                x: x + 40,
                y: y + 150,
            });
        });

        it("moving an element into a group", async () => {
            await showBillingStory();

            const { before, afterAction } = await symmetry(() =>
                modeling().moveElements(
                    [shape("receipt")],
                    { x: 0, y: 0 },
                    shape("billing"),
                ),
            );

            expect(saved(before, "receipt")).not.toHaveProperty("parent");
            expect(saved(afterAction, "receipt")).toHaveProperty(
                "parent",
                "billing",
            );
        });

        it("moving a member out of its group", async () => {
            await showBillingStory();
            const root = get<Canvas>("canvas").getRootElement() as Shape;

            const { before, afterAction } = await symmetry(() =>
                modeling().moveElements(
                    [shape("alice")],
                    { x: 0, y: 500 },
                    root,
                ),
            );

            expect(saved(before, "alice")).toHaveProperty("parent", "billing");
            expect(saved(afterAction, "alice")).not.toHaveProperty("parent");
        });

        it.each([
            {
                what: "a group, which takes in what it grows over",
                id: "billing",
            },
            { what: "an annotation", id: "note" },
        ])("resizing $what", async ({ id }) => {
            await showBillingStory();
            const { x, y, width, height } = shape(id);
            const grown = { x, y, width: width + 400, height: height + 60 };

            const { afterAction } = await symmetry(() =>
                modeling().resizeShape(shape(id), grown),
            );

            expect(saved(afterAction, id)).toMatchObject(grown);
        });

        it("reconnecting the end of an activity", async () => {
            await showBillingStory();

            const { afterAction } = await symmetry(() =>
                modeling().reconnectEnd(
                    connection("files"),
                    shape("invoice"),
                    centreOf("invoice"),
                ),
            );

            expect(saved(afterAction, "files")).toMatchObject({
                source: "bob",
                target: "invoice",
            });
        });

        it("moving the points of an activity", async () => {
            await showBillingStory();
            const [start, end] = connection("goes").waypoints;
            const bent = [
                { x: start.x, y: start.y },
                { x: 550, y: 250 },
                { x: end.x, y: end.y },
            ];

            const { afterAction } = await symmetry(() =>
                modeling().updateWaypoints(connection("goes"), bent),
            );

            expect(saved(afterAction, "goes")["waypoints"]).toEqual(bent);
        });
    });

    describe("the label editor", () => {
        /**
         * A group has no fill, so the double click lands on its lower
         * border, clear of the palette on the left and of its members;
         * the other elements take it in their centre.
         */
        async function openLabelEditor(id: string): Promise<HTMLElement> {
            const hit = hitArea(id);
            const { width, height } = hit.getBoundingClientRect();
            await userEvent.dblClick(hit, {
                force: true,
                ...(id === "billing"
                    ? { position: { x: width / 2, y: height - 2 } }
                    : {}),
            } as never);
            await expect
                .poll(() => document.activeElement?.className)
                .toContain("djs-direct-editing-content");
            return diagram!.container.querySelector<HTMLElement>(
                ".djs-direct-editing-content",
            )!;
        }

        it.each([
            { what: "an actor", id: "alice", text: "Alice Smith" },
            { what: "a work object", id: "invoice", text: "Bill" },
            { what: "a group", id: "billing", text: "Accounts" },
            {
                what: "an annotation, over several lines",
                id: "note",
                text: "only on Mondays\nand on Fridays\nbut never in May",
            },
        ])("committing a new label on $what", async ({ id, text }) => {
            await showBillingStory();
            const editor = await openLabelEditor(id);

            await symmetry(async () => {
                await userEvent.fill(editor, text);
                await userEvent.keyboard("{Enter}");
                await expect
                    .poll(() =>
                        diagram!.container.querySelector(
                            ".djs-direct-editing-content",
                        ),
                    )
                    .toBeNull();
            });
        });
    });
});
