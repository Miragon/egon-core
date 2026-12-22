import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import {
    aGroupChain,
    aStoryDocument,
} from "../../../../__tests__/builders/largeStories";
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
import type { ElementRecord } from "../../../../story/domain/elementRecord";
import { ElementType } from "../../../../story/domain/elementTypes";
import type { DomainStoryModeling } from "../../modeling/DomainStoryModeling";

/**
 * Editing never nests groups more than 1,000 deep (ADR EDT-9): a drop, a
 * paste and a resize at the innermost group of a 999-deep chain land and
 * take in only what stays within the limit, each in one undo step
 * (ADR EDT-5).
 *
 * Browser tier (ADR TST-2): every case imports a story and edits it through
 * diagram-js commands on a real canvas.
 */

const DEPTH = 999;
/** At depth 999, drawn from (9980, 9980) to (10100, 10100). */
const INNERMOST = `g${DEPTH - 1}`;
/** At depth 998, drawn from (9970, 9970) to (10110, 10110). */
const ENCLOSING = `g${DEPTH - 2}`;
/** Where each dropped or pasted element's top-left corner goes: in INNERMOST. */
const DROP_AT = 10_040;
const ROOT = "root";

interface Session {
    readonly diagram: TestDiagram;
    readonly commandStack: CommandStack;
    readonly modeling: DomainStoryModeling;
    readonly copyPaste: CopyPaste;
    shape(id: string): Shape;
    /** The id of the element's parent, or `root` for the background. */
    parentOf(id: string): string | undefined;
    /** Moves `id` so its top-left corner lies at DROP_AT, onto `targetId`. */
    drop(id: string, targetId: string): void;
}

function record(
    id: string,
    type: string,
    bounds: { x: number; y: number; width: number; height: number },
    parent?: string,
): ElementRecord {
    return {
        id,
        type,
        name: "",
        ...bounds,
        ...(parent ? { parent } : {}),
    } as unknown as ElementRecord;
}

/**
 * The chain, and beside it on the background the group single, the group
 * pair holding pairInner, and the actor alice. In ENCLOSING, beside
 * INNERMOST and just outside its outline, lie the group plain and the group
 * nested holding nestedInner.
 */
function chainStory() {
    const GROUP: string = ElementType.GROUP;
    return aStoryDocument(
        [
            ...aGroupChain(DEPTH, "outermost-first"),
            record("single", GROUP, { x: 25_000, y: 0, width: 50, height: 50 }),
            record("pair", GROUP, { x: 25_000, y: 500, width: 60, height: 60 }),
            record(
                "pairInner",
                GROUP,
                { x: 25_010, y: 510, width: 20, height: 20 },
                "pair",
            ),
            record("alice", `${ElementType.ACTOR}${TEST_ICON_NAMES.person}`, {
                x: 25_000,
                y: 1_000,
                width: 75,
                height: 75,
            }),
            record(
                "plain",
                GROUP,
                { x: 9_972, y: 9_972, width: 30, height: 30 },
                ENCLOSING,
            ),
            record(
                "nested",
                GROUP,
                { x: 9_973, y: 9_973, width: 30, height: 30 },
                ENCLOSING,
            ),
            record(
                "nestedInner",
                GROUP,
                { x: 9_975, y: 9_975, width: 10, height: 10 },
                "nested",
            ),
        ],
        TEST_ICON_SET,
    );
}

async function sessionShowingChain(): Promise<Session> {
    const diagram = await createTestDiagram();
    diagram.client.import(chainStory());
    const get = <T>(token: string): T => diagram.services.get<T>(token);
    const registry = get<ElementRegistry>("elementRegistry");
    const root = get<Canvas>("canvas").getRootElement();
    const commandStack = get<CommandStack>("commandStack");
    const modeling = get<DomainStoryModeling>("modeling");
    commandStack.clear();
    const shape = (id: string) => registry.get(id) as Shape;
    return {
        diagram,
        commandStack,
        modeling,
        copyPaste: get<CopyPaste>("copyPaste"),
        shape,
        parentOf: (id) => {
            const parent = (registry.get(id) as Element | undefined)?.parent;
            return parent === root ? ROOT : parent?.id;
        },
        drop: (id, targetId) => {
            const dropped = shape(id);
            modeling.moveElements(
                [dropped],
                { x: DROP_AT - dropped.x, y: DROP_AT - dropped.y },
                shape(targetId),
            );
        },
    };
}

/** Undoes the action, which must have been one undo step. */
function undoTheOneStep(session: Session): void {
    session.commandStack.undo();
    expect(session.commandStack.canUndo()).toBe(false);
}

describe("editing at the innermost group of a 999-deep chain", () => {
    let session: Session | undefined;

    afterEach(() => {
        session?.diagram.cleanup();
        session = undefined;
    });

    it("a group dropped there lands in it, at depth 1,000", async () => {
        session = await sessionShowingChain();

        session.drop("single", INNERMOST);

        expect(session.parentOf("single")).toBe(INNERMOST);
        undoTheOneStep(session);
        expect(session.parentOf("single")).toBe(ROOT);
    });

    it("a group holding a group dropped there lands in the group at depth 998", async () => {
        session = await sessionShowingChain();

        session.drop("pair", INNERMOST);

        expect(session.parentOf("pair")).toBe(ENCLOSING);
        expect(session.parentOf("pairInner")).toBe("pair");
        expect(session.shape("pair").x).toBe(DROP_AT);
        undoTheOneStep(session);
        expect(session.parentOf("pair")).toBe(ROOT);
        expect(session.shape("pair").x).toBe(25_000);
    });

    it("an actor dropped there lands in it", async () => {
        session = await sessionShowingChain();

        session.drop("alice", INNERMOST);

        expect(session.parentOf("alice")).toBe(INNERMOST);
        undoTheOneStep(session);
        expect(session.parentOf("alice")).toBe(ROOT);
    });

    it("a pasted group lands in it", async () => {
        session = await sessionShowingChain();
        const current = session;
        const before = current.shape(INNERMOST).children.length;

        current.copyPaste.copy([current.shape("single")] as never);
        current.copyPaste.paste({
            element: current.shape(INNERMOST),
            point: { x: DROP_AT + 25, y: DROP_AT + 25 },
        });

        const pasted = current.shape(INNERMOST).children;
        expect(pasted).toHaveLength(before + 1);
        expect(pasted[before]["type"]).toBe(ElementType.GROUP);
        undoTheOneStep(current);
        expect(current.shape(INNERMOST).children).toHaveLength(before);
    });

    it("a pasted group holding a group lands in the group at depth 998", async () => {
        session = await sessionShowingChain();
        const current = session;
        const enclosed = current.shape(ENCLOSING).children.length;

        current.copyPaste.copy([current.shape("pair")] as never);
        current.copyPaste.paste({
            element: current.shape(INNERMOST),
            point: { x: DROP_AT + 30, y: DROP_AT + 30 },
        });

        expect(current.shape(INNERMOST).children).toEqual([]);
        const members = current.shape(ENCLOSING).children;
        expect(members).toHaveLength(enclosed + 1);
        const pasted = members[enclosed] as Shape;
        expect(pasted.id).not.toBe("pair");
        expect({ x: pasted.x, y: pasted.y }).toEqual({
            x: DROP_AT,
            y: DROP_AT,
        });
        expect(pasted.children.map((member) => member["type"])).toEqual([
            ElementType.GROUP,
        ]);
        undoTheOneStep(current);
        expect(current.shape(ENCLOSING).children).toHaveLength(enclosed);
    });

    it("resizing it takes in a group with no group inside, but not a group with a group inside", async () => {
        session = await sessionShowingChain();

        session.modeling.resizeShape(session.shape(INNERMOST), {
            x: 9_971,
            y: 9_971,
            width: 129,
            height: 129,
        });

        expect(session.parentOf("plain")).toBe(INNERMOST);
        expect(session.parentOf("nested")).toBe(ENCLOSING);
        expect(session.parentOf("nestedInner")).toBe("nested");
        undoTheOneStep(session);
        expect(session.parentOf("plain")).toBe(ENCLOSING);
        expect(session.shape(INNERMOST).x).toBe(9_980);
    });
});

describe("a pasted group holding an activity", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    it("is measured with its members and pasted whole, in one undo step", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 300, y: 250 },
            width: 400,
            height: 300,
        });
        const alice = addActor(modeler, {
            point: { x: 200, y: 200 },
            parent: billing,
        });
        const invoice = addWorkObject(modeler, {
            point: { x: 400, y: 200 },
            parent: billing,
        });
        connect(modeler, alice, invoice);
        const copyPaste = modeler.get<CopyPaste>("copyPaste");
        const root = modeler.root as unknown as Shape;
        const before = root.children.length;
        modeler.commandStack.clear();

        copyPaste.copy([billing] as never);
        copyPaste.paste({ element: root, point: { x: 1_000, y: 250 } });

        expect(root.children).toHaveLength(before + 1);
        const pasted = root.children[before] as Shape;
        expect(pasted.children.map((member) => member["type"])).toEqual([
            `${ElementType.ACTOR}${TEST_ICON_NAMES.person}`,
            `${ElementType.WORK_OBJECT}${TEST_ICON_NAMES.document}`,
            ElementType.ACTIVITY,
        ]);
        modeler.commandStack.undo();
        expect(modeler.commandStack.canUndo()).toBe(false);
        expect(root.children).toHaveLength(before);
    });
});
