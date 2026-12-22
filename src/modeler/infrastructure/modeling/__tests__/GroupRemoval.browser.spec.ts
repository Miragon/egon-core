import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type Canvas from "diagram-js/lib/core/Canvas";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

/**
 * Removing a group keeps its members, whichever way the user removes it, and
 * one removal is one undo step (ADR EDT-5, ADR EDT-6). Browser tier: every
 * case imports a story and removes through diagram-js commands (ADR TST-2).
 */

/**
 * `billing` holds alice, the invoice and the activity between them;
 * `archive` holds bob; carol stands outside every group.
 */
function billingStory(): DomainStoryDocument {
    return aStory()
        .actor("alice", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 100, y: 100 },
        })
        .workObject("invoice", {
            icon: TEST_ICON_NAMES.document,
            at: { x: 300, y: 100 },
        })
        .activity("alice", "invoice", { id: "writes", number: 1 })
        .group(["alice", "invoice"], { id: "billing" })
        .actor("bob", { icon: TEST_ICON_NAMES.person, at: { x: 100, y: 400 } })
        .group(["bob"], { id: "archive" })
        .actor("carol", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 600, y: 400 },
        })
        .toDocument(TEST_ICON_SET);
}

/** `outer` holds `inner`, which holds dave. */
function nestedStory(): DomainStoryDocument {
    return aStory()
        .actor("dave", { icon: TEST_ICON_NAMES.person, at: { x: 200, y: 200 } })
        .group(["dave"], { id: "inner" })
        .group(["inner"], { id: "outer" })
        .toDocument(TEST_ICON_SET);
}

const BILLING_IDS = [
    "alice",
    "invoice",
    "writes",
    "billing",
    "bob",
    "archive",
    "carol",
] as const;

const ROOT = "root";

interface Session {
    readonly diagram: TestDiagram;
    readonly commandStack: CommandStack;
    readonly registry: ElementRegistry;
    readonly selection: Selection;
    readonly eventBus: EventBus;
    get<T>(token: string): T;
    element(id: string): Element;
    /** The id of the element's parent, or `root` for the background. */
    parentOf(id: string): string | undefined;
    liveIds(ids: readonly string[]): string[];
}

async function sessionShowing(document: DomainStoryDocument): Promise<Session> {
    const diagram = await createTestDiagram();
    diagram.client.import(document);
    const get = <T>(token: string): T => diagram.services.get<T>(token);
    const registry = get<ElementRegistry>("elementRegistry");
    const root = get<Canvas>("canvas").getRootElement();
    const commandStack = get<CommandStack>("commandStack");
    commandStack.clear();
    return {
        diagram,
        commandStack,
        registry,
        selection: get<Selection>("selection"),
        eventBus: get<EventBus>("eventBus"),
        get,
        element: (id) => registry.get(id) as Element,
        parentOf: (id) => {
            const parent = (registry.get(id) as Element | undefined)?.parent;
            return parent === root ? ROOT : parent?.id;
        },
        liveIds: (ids) => ids.filter((id) => registry.get(id) !== undefined),
    };
}

type Gesture = (session: Session) => void | Promise<void>;

function openPadEntry(session: Session, action: string): HTMLElement {
    const entry = session.diagram.container.querySelector<HTMLElement>(
        `.djs-context-pad.open [data-action="${action}"]`,
    );
    expect(entry, `missing context-pad action ${action}`).not.toBeNull();
    return entry!;
}

function pressOnCanvas(session: Session, init: KeyboardEventInit): void {
    const target = session.get<Keyboard>("keyboard").getBinding();
    target.dispatchEvent(
        new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            ...init,
        }),
    );
}

const GESTURES: Record<string, Gesture> = {
    "the context pad": (session) => {
        const selected = session.selection.get();
        const action =
            selected.length === 1 && selected[0]["type"].endsWith("group")
                ? "deleteGroup"
                : "delete";
        openPadEntry(session, action).click();
    },
    "the Delete key": (session) => pressOnCanvas(session, { key: "Delete" }),
    "Ctrl+X": (session) => pressOnCanvas(session, { key: "x", ctrlKey: true }),
    "the cut editor action": (session) => {
        session.get<EditorActions>("editorActions").trigger("cut", {});
    },
};

interface RemovalCase {
    readonly selected: readonly string[];
    readonly removed: readonly string[];
    /** Members the removal lifts out, with the parent they end up in. */
    readonly lifted: Readonly<Record<string, string>>;
}

const REMOVAL_CASES: Record<string, RemovalCase> = {
    "a group alone": {
        selected: ["billing"],
        removed: ["billing"],
        lifted: { alice: ROOT, invoice: ROOT },
    },
    "a group and an actor outside it": {
        selected: ["billing", "carol"],
        removed: ["billing", "carol"],
        lifted: { alice: ROOT, invoice: ROOT },
    },
    "two groups": {
        selected: ["billing", "archive"],
        removed: ["billing", "archive"],
        lifted: { alice: ROOT, invoice: ROOT, bob: ROOT },
    },
    "two groups and an actor outside them": {
        selected: ["billing", "archive", "carol"],
        removed: ["billing", "archive", "carol"],
        lifted: { alice: ROOT, invoice: ROOT, bob: ROOT },
    },
    // The activity goes because its source does, as for any removed actor.
    "a group and one of its members": {
        selected: ["billing", "alice"],
        removed: ["billing", "alice", "writes"],
        lifted: { invoice: ROOT },
    },
};

/** Every top-level and nested `elements.delete`, with its element count. */
function recordDeletes(session: Session): number[] {
    const sizes: number[] = [];
    session.eventBus.on(
        "commandStack.elements.delete.preExecute",
        (event: any) => {
            sizes.push(event.context.elements.length);
        },
    );
    return sizes;
}

describe("removing groups", () => {
    let session: Session | undefined;

    afterEach(() => {
        session?.diagram.cleanup();
        session = undefined;
    });

    describe.each(Object.entries(GESTURES))("through %s", (_name, gesture) => {
        it.each(Object.entries(REMOVAL_CASES))(
            "removes %s in one undo step and keeps the other members",
            async (_caseName, removal) => {
                session = await sessionShowing(billingStory());
                const current = session;
                const kept = BILLING_IDS.filter(
                    (id) => !removal.removed.includes(id),
                );
                const parentsBefore = Object.fromEntries(
                    BILLING_IDS.map((id) => [id, current.parentOf(id)]),
                );
                const deletes = recordDeletes(current);
                const storyChanged = vi.fn();
                current.diagram.client.on("story.changed", storyChanged);
                current.selection.select(
                    removal.selected.map((id) => current.element(id)),
                );

                await gesture(current);
                await current.diagram.events.flush();

                expect(current.liveIds(BILLING_IDS)).toEqual(kept);
                Object.entries(removal.lifted).forEach(([id, parent]) =>
                    expect(current.parentOf(id), id).toBe(parent),
                );
                expect(deletes.every((size) => size > 0)).toBe(true);
                expect(storyChanged).toHaveBeenCalledTimes(1);

                current.commandStack.undo();
                expect(current.liveIds(BILLING_IDS)).toEqual([...BILLING_IDS]);
                expect(
                    Object.fromEntries(
                        BILLING_IDS.map((id) => [id, current.parentOf(id)]),
                    ),
                ).toEqual(parentsBefore);
                expect(current.commandStack.canUndo()).toBe(false);

                current.commandStack.redo();
                expect(current.liveIds(BILLING_IDS)).toEqual(kept);
                expect(current.commandStack.canRedo()).toBe(false);
            },
        );
    });

    // dave lies in `inner`, which nobody selected, inside the selected `outer`.
    it.each(Object.entries(GESTURES))(
        "removes a selected member of a nested group that stays through %s",
        async (_name, gesture) => {
            session = await sessionShowing(nestedStory());
            const current = session;
            current.selection.select([
                current.element("outer"),
                current.element("dave"),
            ]);

            await gesture(current);

            expect(current.liveIds(["dave", "inner", "outer"])).toEqual([
                "inner",
            ]);
            expect(current.parentOf("inner")).toBe(ROOT);
            current.commandStack.undo();
            expect(current.parentOf("dave")).toBe("inner");
            expect(current.parentOf("inner")).toBe("outer");
            expect(current.commandStack.canUndo()).toBe(false);
        },
    );

    it("lifts a member of two nested removed groups to the background", async () => {
        session = await sessionShowing(nestedStory());
        const current = session;
        current.selection.select([
            current.element("outer"),
            current.element("inner"),
        ]);

        GESTURES["the context pad"](current);

        expect(current.liveIds(["dave", "inner", "outer"])).toEqual(["dave"]);
        expect(current.parentOf("dave")).toBe(ROOT);
        current.commandStack.undo();
        expect(current.parentOf("dave")).toBe("inner");
        expect(current.parentOf("inner")).toBe("outer");
        expect(current.commandStack.canUndo()).toBe(false);
    });

    it("keeps a nested group with its own members when only the outer group goes", async () => {
        session = await sessionShowing(nestedStory());
        const current = session;
        current.selection.select([current.element("outer")]);

        GESTURES["the Delete key"](current);

        expect(current.liveIds(["dave", "inner", "outer"])).toEqual([
            "dave",
            "inner",
        ]);
        expect(current.parentOf("inner")).toBe(ROOT);
        expect(current.parentOf("dave")).toBe("inner");
    });

    describe("cut", () => {
        function clipboardIds(current: Session): string[] {
            const tree = current.get<Clipboard>("clipboard").get() as Record<
                string,
                { id: string }[]
            >;
            return Object.values(tree)
                .flat()
                .map((descriptor) => descriptor.id)
                .sort();
        }

        it.each([
            [["billing"], ["billing"]],
            [
                ["billing", "alice"],
                ["alice", "billing"],
            ],
            [
                ["billing", "carol"],
                ["billing", "carol"],
            ],
        ])(
            "puts exactly the cut elements of %j on the clipboard",
            async (selected, expected) => {
                session = await sessionShowing(billingStory());
                const current = session;
                current.selection.select(
                    selected.map((id) => current.element(id)),
                );

                GESTURES["the cut editor action"](current);

                expect(clipboardIds(current)).toEqual(expected);
            },
        );

        it("puts a selected member of a nested group that stays on the clipboard", async () => {
            session = await sessionShowing(nestedStory());
            const current = session;
            current.selection.select([
                current.element("outer"),
                current.element("dave"),
            ]);

            GESTURES["the cut editor action"](current);

            expect(clipboardIds(current)).toEqual(["dave", "outer"]);
        });

        it("pastes a cut group without duplicating the members it left behind", async () => {
            session = await sessionShowing(billingStory());
            const current = session;
            const countOf = (type: string) =>
                current.registry.filter((element) => element["type"] === type)
                    .length;
            const actorType = `domainStory:actor${TEST_ICON_NAMES.person}`;
            const groupType = "domainStory:group";
            current.selection.select([current.element("billing")]);

            GESTURES["the cut editor action"](current);
            current.get<CopyPaste>("copyPaste").paste({
                element: current
                    .get<Canvas>("canvas")
                    .getRootElement() as unknown as Shape,
                point: { x: 700, y: 100 },
            });

            expect(countOf(actorType)).toBe(3);
            expect(countOf(groupType)).toBe(2);
        });
    });
});
