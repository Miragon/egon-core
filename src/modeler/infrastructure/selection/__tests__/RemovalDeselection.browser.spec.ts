import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Element, Shape } from "diagram-js/lib/model/Types";
import { afterEach, describe, expect, it } from "vitest";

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
import { ElementType } from "../../../../story/domain/elementTypes";
import type { ColorPickerCoordinator } from "../../color-picker/ColorPickerCoordinator";

/**
 * A removal takes everything it is about to remove out of the selection in
 * one step (ADR ARC-11). Browser tier: every case imports a story and removes
 * through diagram-js commands (ADR TST-2).
 */

/**
 * `billing` holds alice, the invoice and the activity between them; carol
 * and the letter she writes stand outside it, and a note is linked to alice.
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
        .activity("alice", "invoice", { id: "files", number: 1 })
        .group(["alice", "invoice"], { id: "billing" })
        .actor("carol", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 100, y: 400 },
        })
        .workObject("letter", {
            icon: TEST_ICON_NAMES.document,
            at: { x: 300, y: 400 },
        })
        .activity("carol", "letter", { id: "writes", number: 2 })
        .annotation("note", { at: { x: 600, y: 100 }, annotates: "alice" })
        .toDocument(TEST_ICON_SET);
}

const EVERY_ID = [
    "alice",
    "invoice",
    "files",
    "billing",
    "carol",
    "letter",
    "writes",
    "note",
    "annotation_link_1",
];

interface SelectionChange {
    readonly selected: string[];
    /** The elements on the canvas while the change is reported. */
    readonly live: string[];
}

interface Session {
    readonly diagram: TestDiagram;
    readonly changes: SelectionChange[];
    get<T>(token: string): T;
    element(id: string): Element;
    select(ids: readonly string[]): void;
    selected(): string[];
    live(): string[];
}

const idsOf = (elements: readonly { id: string }[]): string[] =>
    elements.map(({ id }) => id);

describe("removing selected elements", () => {
    let session: Session;

    afterEach(() => session.diagram.cleanup());

    async function showBillingStory(): Promise<void> {
        const diagram = await createTestDiagram();
        diagram.client.import(billingStory());
        const get = <T>(token: string): T => diagram.services.get<T>(token);
        const registry = get<ElementRegistry>("elementRegistry");
        const selection = get<Selection>("selection");
        const live = () => EVERY_ID.filter((id) => registry.get(id));
        const changes: SelectionChange[] = [];
        get<CommandStack>("commandStack").clear();
        const element = (id: string) => registry.get(id) as Element;
        session = {
            diagram,
            changes,
            get,
            element,
            select: (ids) => {
                selection.select(ids.map(element));
                changes.length = 0;
            },
            selected: () => idsOf(selection.get()),
            live,
        };
        get<EventBus>("eventBus").on(
            "selection.changed",
            (event: { newSelection: Element[] }) => {
                changes.push({
                    selected: idsOf(event.newSelection),
                    live: live(),
                });
            },
        );
    }

    function remove(ids: readonly string[]): void {
        session
            .get<Modeling>("modeling")
            .removeElements(ids.map(session.element));
    }

    const USER_REMOVALS: Record<string, () => void> = {
        "the Delete key's editor action": () =>
            session
                .get<EditorActions>("editorActions")
                .trigger("removeSelection", {}),
        "a cut": () =>
            session.get<EditorActions>("editorActions").trigger("cut", {}),
        "the context pad": () =>
            session.diagram.container
                .querySelector<HTMLElement>(
                    '.djs-context-pad.open [data-action="delete"]',
                )!
                .click(),
    };

    it.each(Object.entries(USER_REMOVALS))(
        "empties the selection once, while every element is still there, through %s",
        async (_name, removeSelection) => {
            await showBillingStory();
            session.select(EVERY_ID);

            removeSelection();

            expect(session.changes).toEqual([{ selected: [], live: EVERY_ID }]);
            expect(session.live()).toEqual([]);
            expect(session.selected()).toEqual([]);
        },
    );

    it("takes the selected connections of a removed element out with it and keeps the rest selected in its order", async () => {
        await showBillingStory();
        session.select([
            "writes",
            "annotation_link_1",
            "carol",
            "alice",
            "note",
            "files",
        ]);

        remove(["alice"]);

        expect(session.changes).toEqual([
            { selected: ["writes", "carol", "note"], live: EVERY_ID },
        ]);
        expect(session.selected()).toEqual(["writes", "carol", "note"]);
        expect(session.live()).toEqual([
            "invoice",
            "billing",
            "carol",
            "letter",
            "writes",
            "note",
        ]);
    });

    it("takes the annotation link of an activity out when the activity goes with its actor", async () => {
        await showBillingStory();
        const link = session
            .get<Modeling>("modeling")
            .connect(
                session.element("files") as Shape,
                session.element("note") as Shape,
                { type: ElementType.ANNOTATION_LINK } as Partial<Connection>,
            ) as Connection;
        session
            .get<Selection>("selection")
            .select([link, session.element("files"), session.element("carol")]);
        session.changes.length = 0;

        remove(["alice"]);

        expect(
            session.get<ElementRegistry>("elementRegistry").get(link.id),
        ).toBeUndefined();
        expect(session.changes).toEqual([
            { selected: ["carol"], live: EVERY_ID },
        ]);
    });

    it("keeps the members a removed group leaves behind selected", async () => {
        await showBillingStory();
        session.select(["billing", "alice", "files", "carol"]);

        remove(["billing"]);

        expect(session.changes).toEqual([
            { selected: ["alice", "files", "carol"], live: EVERY_ID },
        ]);
        expect(session.selected()).toEqual(["alice", "files", "carol"]);
    });

    it("takes the members removed with their group out in the same step, with their connections", async () => {
        await showBillingStory();
        session.select(["billing", "alice", "files", "invoice", "carol"]);

        remove(["billing", "alice"]);

        expect(session.changes).toEqual([
            { selected: ["invoice", "carol"], live: EVERY_ID },
        ]);
    });

    it("reports no selection change when no selected element goes", async () => {
        await showBillingStory();
        session.select(["carol", "writes"]);

        remove(["alice", "billing"]);

        expect(session.changes).toEqual([]);
        expect(session.selected()).toEqual(["carol", "writes"]);
    });

    it("leaves the selection alone on undo and empties it once on redo", async () => {
        await showBillingStory();
        session.select(EVERY_ID);
        remove(EVERY_ID);
        session.changes.length = 0;
        const commandStack = session.get<CommandStack>("commandStack");

        commandStack.undo();

        expect(session.live()).toEqual(EVERY_ID);
        expect(session.changes).toEqual([]);
        expect(session.selected()).toEqual([]);

        session.select(EVERY_ID);
        commandStack.redo();

        expect(session.live()).toEqual([]);
        expect(session.changes).toEqual([{ selected: [], live: EVERY_ID }]);
    });

    it("takes pasted elements out of the selection once when their paste is undone", async () => {
        await showBillingStory();
        const copyPaste = session.get<CopyPaste>("copyPaste");
        copyPaste.copy(["alice", "files", "invoice"].map(session.element));
        const pasted = copyPaste.paste({
            element: session
                .get<Canvas>("canvas")
                .getRootElement() as unknown as Shape,
            point: { x: 700, y: 500 },
        }) as unknown as Element[];
        expect(pasted).toHaveLength(3);
        session
            .get<Selection>("selection")
            .select([...pasted, session.element("carol")]);
        session.changes.length = 0;

        session.get<CommandStack>("commandStack").undo();

        expect(session.changes).toEqual([
            { selected: ["carol"], live: EVERY_ID },
        ]);
        expect(session.selected()).toEqual(["carol"]);
        expect(session.live()).toEqual(EVERY_ID);
    });

    it("closes the color picker before the selection changes", async () => {
        await showBillingStory();
        const order: string[] = [];
        const eventBus = session.get<EventBus>("eventBus");
        session.select(["alice", "carol"]);
        eventBus.on("dst.colorPicker.closed", () => {
            order.push("color picker closed");
        });
        // Before every other listener of the change, the picker's included.
        eventBus.on("selection.changed", 5000, () => {
            order.push("selection changed");
        });
        session
            .get<ColorPickerCoordinator>("domainStoryColorPickerCoordinator")
            .request([session.element("alice"), session.element("carol")]);

        remove(["alice", "carol"]);

        expect(order).toEqual(["color picker closed", "selection changed"]);
    });

    it("lets a listener that hears the color picker close import another story", async () => {
        await showBillingStory();
        session.select(["alice", "carol"]);
        const { client } = session.diagram;
        const importDave = () =>
            client.import(
                aStory()
                    .actor("dave", { icon: TEST_ICON_NAMES.person })
                    .toDocument(TEST_ICON_SET),
            );
        let closings = 0;
        session.get<EventBus>("eventBus").on("dst.colorPicker.closed", () => {
            if (closings++ === 0) importDave();
        });
        session
            .get<ColorPickerCoordinator>("domainStoryColorPickerCoordinator")
            .request([session.element("alice"), session.element("carol")]);

        expect(() => remove(["alice", "carol"])).not.toThrow();

        const registry = session.get<ElementRegistry>("elementRegistry");
        expect(registry.get("dave")).toBeDefined();
        expect(registry.get("invoice")).toBeUndefined();
        expect(session.get<Selection>("selection").get()).toEqual([]);
    });

    it("moves the selection on when an icon change replaces a selected actor", async () => {
        await showBillingStory();
        session.select(["carol", "alice"]);
        const alice = session.element("alice") as Shape;

        session.get<Modeling>("modeling").replaceShape(
            alice,
            {
                type: alice["type"],
                x: 150,
                y: 150,
                width: 75,
                height: 75,
            } as Partial<Shape>,
            {},
        );

        expect(session.changes.map(({ selected }) => selected)).toEqual([
            ["carol"],
        ]);
    });
});
