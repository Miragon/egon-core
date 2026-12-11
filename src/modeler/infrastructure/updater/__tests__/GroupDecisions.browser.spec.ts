import { afterEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type { Connection, Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import { expectUndoRedoSymmetry } from "../../../../__tests__/helpers/undoRedoSymmetry";
import type { DomainStoryElementFactory } from "../../element-factory/DomainStoryElementFactory";
import type { DomainStoryModeling } from "../../modeling/DomainStoryModeling";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../../../story/domain/elementTypes";

/**
 * Where a group lands, which elements it takes in and how undo and redo
 * replay both, for the user actions whose group decisions no other spec
 * pins: a group created on an actor, a bulk move onto a member of a
 * selected group, a paste, a group carried inside its moved container,
 * several groups moved together, and a group created over a group and an
 * element that group covers.
 *
 * Browser tier (ADR TST-2): every case creates and moves elements through
 * diagram-js commands on a real canvas.
 */

let modeler: TestModeler | undefined;
let diagram: TestDiagram | undefined;

afterEach(() => {
    modeler?.cleanup();
    modeler = undefined;
    diagram?.cleanup();
    diagram = undefined;
});

function backgroundOf(current: TestModeler): Shape {
    return current.root as unknown as Shape;
}

describe("a group created on an actor", () => {
    it("lands in the actor's container and takes the actor in; undo and redo restore both", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 600,
            height: 400,
        });
        const alice = addActor(modeler, {
            point: { x: 400, y: 300 },
            parent: billing,
        });

        const drafts = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 300,
            height: 200,
            parent: alice,
        });

        expect(drafts.parent).toBe(billing);
        expect(alice.parent).toBe(drafts);
        expect(billing.children).toEqual([drafts]);

        modeler.commandStack.undo();

        expect(modeler.elementRegistry.get(drafts.id)).toBeUndefined();
        expect(alice.parent).toBe(billing);
        expect(billing.children).toEqual([alice]);

        modeler.commandStack.redo();

        expect(drafts.parent).toBe(billing);
        expect(alice.parent).toBe(drafts);
        expect(billing.children).toEqual([drafts]);
    });
});

describe("a bulk move onto a member of a selected group", () => {
    it("keeps the group in its container; undo restores it", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 700,
            height: 500,
        });
        const drafts = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 200,
            parent: billing,
        });
        const draft = addWorkObject(modeler, {
            point: { x: 300, y: 300 },
            parent: drafts,
        });
        const carol = addActor(modeler, { point: { x: 1000, y: 600 } });

        modeler.modeling.moveElements([drafts, carol], { x: 10, y: 10 }, draft);

        expect(drafts.parent).toBe(billing);
        expect(carol.parent).toBe(billing);
        expect(draft.parent).toBe(drafts);

        modeler.commandStack.undo();

        expect(drafts.parent).toBe(billing);
        expect(carol.parent).toBe(backgroundOf(modeler));
        expect(billing.children).toEqual([drafts]);
        expect(draft.parent).toBe(drafts);
    });
});

describe("a bulk move of several groups onto a member of the second", () => {
    it("lands every element in the container of the group that holds the target", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 700,
            height: 500,
        });
        const drafts = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 200,
            parent: billing,
        });
        const draft = addWorkObject(modeler, {
            point: { x: 300, y: 300 },
            parent: drafts,
        });
        // Selected first, on the background and far from billing, so only
        // the group holding the target can make billing the landing place.
        const archive = addGroup(modeler, {
            point: { x: 1100, y: 300 },
            width: 200,
            height: 150,
        });

        modeler.modeling.moveElements(
            [archive, drafts],
            { x: 10, y: 10 },
            draft,
        );

        expect(archive.parent).toBe(billing);
        expect(drafts.parent).toBe(billing);
        expect(draft.parent).toBe(drafts);

        modeler.commandStack.undo();

        expect(archive.parent).toBe(backgroundOf(modeler));
        expect(billing.children).toEqual([drafts]);
    });
});

describe("taking in an actor", () => {
    it("keeps the bendpoints of an activity attached to it", () => {
        modeler = createTestModeler();
        const alice = addActor(modeler, { point: { x: 200, y: 200 } });
        const invoice = addWorkObject(modeler, { point: { x: 600, y: 500 } });
        const writes = connect(modeler, alice, invoice) as Connection;
        const routed = [
            { x: 237, y: 200 },
            { x: 400, y: 200 },
            { x: 400, y: 500 },
            { x: 563, y: 500 },
        ];
        modeler.modeling.updateWaypoints(writes, routed);
        const before = writes.waypoints.map(({ x, y }) => ({ x, y }));

        addGroup(modeler, {
            point: { x: 200, y: 200 },
            width: 300,
            height: 200,
        });

        expect(alice.parent?.["type"]).toBe(ElementTypes.GROUP);
        expect(writes.waypoints.map(({ x, y }) => ({ x, y }))).toEqual(before);
    });
});

describe("a pasted group with members", () => {
    it("takes in what it covers after the whole paste, in one undo step", () => {
        modeler = createTestModeler();
        // billing spans (100, 150) to (400, 350).
        const billing = addGroup(modeler, {
            point: { x: 250, y: 250 },
            width: 300,
            height: 200,
        });
        addActor(modeler, { point: { x: 200, y: 200 }, parent: billing });
        // Inside billing's outline but not its member; the paste creates its
        // copy after the copy of billing.
        const loose = addWorkObject(modeler, { point: { x: 330, y: 290 } });
        expect(loose.parent).toBe(backgroundOf(modeler));
        // The paste centres billing's copy on (700, 450), so it spans
        // (550, 350) to (850, 550) and covers this actor's top-left corner.
        const resting = addActor(modeler, { point: { x: 800, y: 500 } });
        const copyPaste = modeler.get<CopyPaste>("copyPaste");
        const elementsBefore = modeler.elementRegistry.getAll().length;

        copyPaste.copy([billing, loose] as never);
        copyPaste.paste({
            element: backgroundOf(modeler),
            point: { x: 700, y: 450 },
        });

        const pasted = resting.parent as Shape;
        expect(pasted).not.toBe(billing);
        expect(pasted["type"]).toBe(ElementTypes.GROUP);
        expect(pasted.parent).toBe(backgroundOf(modeler));
        expect(pasted.children.map((member) => member["type"])).toEqual([
            `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
            `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
            `${ElementTypes.WORKOBJECT}${TEST_ICON_NAMES.document}`,
        ]);
        expect(pasted.children[1]).toBe(resting);
        expect(pasted.children[2]).not.toBe(loose);

        modeler.commandStack.undo();

        expect(resting.parent).toBe(backgroundOf(modeler));
        expect(modeler.elementRegistry.get(pasted.id)).toBeUndefined();
        expect(modeler.elementRegistry.getAll()).toHaveLength(elementsBefore);
    });
});

describe("a group carried inside its moved container", () => {
    it("takes in a member of that container that its outline covers", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 700,
            height: 500,
        });
        const drafts = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 200,
            parent: billing,
        });
        // Created inside billing after drafts, so drafts never judged it.
        const draft = addWorkObject(modeler, {
            point: { x: 300, y: 300 },
            parent: billing,
        });
        expect(draft.parent).toBe(billing);

        modeler.modeling.moveElements([billing], { x: 20, y: 0 });

        expect(drafts.parent).toBe(billing);
        expect(draft.parent).toBe(drafts);

        modeler.commandStack.undo();

        expect(draft.parent).toBe(billing);
        expect(billing.children).toEqual([drafts, draft]);
    });
});

describe("several groups moved together", () => {
    it("judge what they take in in the order they were moved", () => {
        modeler = createTestModeler();
        // outer spans (100, 100) to (500, 500).
        const outer = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 400,
            height: 400,
        });
        // inner spans (400, 400) to (700, 700): its top-left lies in outer.
        const inner = addGroup(modeler, {
            point: { x: 550, y: 550 },
            width: 300,
            height: 300,
        });
        // Its top-left lies in inner, not in outer.
        const alice = addActor(modeler, { point: { x: 640, y: 640 } });
        expect(inner.parent).toBe(backgroundOf(modeler));
        expect(alice.parent).toBe(backgroundOf(modeler));

        modeler.modeling.moveElements([outer, inner], { x: 1, y: 0 });

        // outer took inner in first, so inner judged outer's contents and
        // never saw alice on the background.
        expect(inner.parent).toBe(outer);
        expect(alice.parent).toBe(backgroundOf(modeler));
        expect(inner.children).toEqual([]);

        modeler.commandStack.undo();

        expect(inner.parent).toBe(backgroundOf(modeler));
        expect(outer.children).toEqual([]);
    });
});

describe("a group created over a group and an element that group covers", () => {
    it("takes both in, and the covering group takes in nothing itself", () => {
        modeler = createTestModeler();
        const drafts = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 200,
        });
        // Drawn after drafts, inside its outline, but not its member.
        const draft = addWorkObject(modeler, { point: { x: 300, y: 300 } });
        expect(draft.parent).toBe(backgroundOf(modeler));

        const billing = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 600,
            height: 400,
        });

        expect(billing.children).toEqual([drafts, draft]);
        expect(drafts.children).toEqual([]);
    });
});

describe("undo and redo replay group membership on the exported story", () => {
    const GROUP_TYPE: string = ElementTypes.GROUP;

    /** alice and the invoice rest left of the empty group archive, carol right of it. */
    function restingStory() {
        return aStory()
            .actor("alice", {
                icon: TEST_ICON_NAMES.person,
                at: { x: 100, y: 100 },
            })
            .workObject("invoice", {
                icon: TEST_ICON_NAMES.document,
                at: { x: 300, y: 100 },
            })
            .actor("carol", {
                icon: TEST_ICON_NAMES.person,
                at: { x: 900, y: 100 },
            })
            .group([], {
                id: "archive",
                at: { x: 500, y: 50 },
                size: { width: 300, height: 300 },
            })
            .toDocument(TEST_ICON_SET);
    }

    function parentOf(id: string, document: DomainStoryDocument) {
        const records = document.domainStory.businessObjects as readonly {
            id: string;
            parent?: string;
        }[];
        return records.find((record) => record.id === id)?.parent;
    }

    it("for a group created over resting elements", async () => {
        diagram = await createTestDiagram();
        const current = diagram;
        await current.client.import(restingStory());
        const modeling = current.services.get<DomainStoryModeling>("modeling");
        const elementFactory =
            current.services.get<DomainStoryElementFactory>("elementFactory");
        const background = current.services
            .get<Canvas>("canvas")
            .getRootElement() as unknown as Shape;
        const billing = elementFactory.create("shape", {
            type: GROUP_TYPE,
            width: 400,
            height: 200,
        } as Partial<Shape>);

        const { afterAction } = await expectUndoRedoSymmetry(current, () => {
            modeling.createShape(billing, { x: 250, y: 125 }, background);
        });

        expect(parentOf("alice", afterAction)).toBe(billing.id);
        expect(parentOf("invoice", afterAction)).toBe(billing.id);
        expect(parentOf("carol", afterAction)).toBeUndefined();
    });

    it("for the space tool moving an element into a group", async () => {
        diagram = await createTestDiagram();
        const current = diagram;
        await current.client.import(restingStory());
        const modeling = current.services.get<DomainStoryModeling>("modeling");
        const carol = current.services
            .get<ElementRegistry>("elementRegistry")
            .get("carol") as Shape;

        const { afterAction } = await expectUndoRedoSymmetry(current, () => {
            modeling.createSpace([carol], [], { x: -300, y: 0 }, "w", 850);
        });

        expect(parentOf("carol", afterAction)).toBe("archive");
    });
});
