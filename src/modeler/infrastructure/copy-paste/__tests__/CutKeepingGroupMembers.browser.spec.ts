import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    aGroupChain,
    aStoryDocument,
} from "../../../../__tests__/builders/largeStories";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import type { ElementRecord } from "../../../../story/domain/elementRecord";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * A cut group keeps the members nobody selected (ADR EDT-6), and the
 * clipboard holds the selected elements beneath them in the order the canvas
 * draws them, so a paste draws them in that order again. Browser tier: every
 * case imports a story and cuts through diagram-js commands (ADR TST-2).
 */

interface Session {
    readonly diagram: TestDiagram;
    readonly commandStack: CommandStack;
    element(id: string): Element;
    /** The id of the element's parent, or `root` for the background. */
    parentOf(id: string): string | undefined;
    /** The ids of what the group draws, bottom first. */
    memberIds(id: string): string[];
    /** Selects `ids` and cuts them as Ctrl+X does. */
    cut(ids: readonly string[]): void;
    /** The ids on the clipboard, level by level, in the order a paste creates them. */
    clipboardIds(): string[][];
}

const ROOT = "root";

async function sessionShowing(document: DomainStoryDocument): Promise<Session> {
    const diagram = await createTestDiagram();
    diagram.client.import(document);
    const get = <T>(token: string): T => diagram.services.get<T>(token);
    const registry = get<ElementRegistry>("elementRegistry");
    const root = get<Canvas>("canvas").getRootElement();
    const commandStack = get<CommandStack>("commandStack");
    commandStack.clear();
    const element = (id: string) => registry.get(id) as Element;
    return {
        diagram,
        commandStack,
        element,
        parentOf: (id) => {
            const parent = (registry.get(id) as Element | undefined)?.parent;
            return parent === root ? ROOT : parent?.id;
        },
        memberIds: (id) =>
            (registry.get(id) as Shape).children.map((child) => child.id),
        cut: (ids) => {
            get<Selection>("selection").select(ids.map(element));
            get<EditorActions>("editorActions").trigger("cut", {});
        },
        clipboardIds: () =>
            Object.values(
                get<Clipboard>("clipboard").get() as Record<
                    string,
                    { id: string }[]
                >,
            ).map((level) => level.map(({ id }) => id)),
    };
}

/**
 * `outer` holds `inner`; `inner` draws `sub` with dave inside, then alice,
 * then bob, as an import draws a group before the other members.
 */
function nestedStory(): DomainStoryDocument {
    const person = { icon: TEST_ICON_NAMES.person };
    return aStory()
        .actor("alice", { ...person, at: { x: 100, y: 100 } })
        .actor("dave", { ...person, at: { x: 300, y: 100 } })
        .group(["dave"], { id: "sub" })
        .actor("bob", { ...person, at: { x: 500, y: 100 } })
        .group(["alice", "sub", "bob"], { id: "inner" })
        .group(["inner"], { id: "outer" })
        .toDocument(TEST_ICON_SET);
}

describe("cutting groups (browser)", () => {
    let session: Session | undefined;

    afterEach(() => {
        session?.diagram.cleanup();
        session = undefined;
    });

    it("cutting groups keeps their members in drawing order", async () => {
        session = await sessionShowing(nestedStory());
        const current = session;
        expect(current.memberIds("inner")).toEqual(["sub", "alice", "bob"]);

        current.cut(["bob", "dave", "outer", "alice"]);

        expect(current.clipboardIds()).toEqual([
            ["outer"],
            ["dave", "alice", "bob"],
        ]);
        expect(current.parentOf("inner")).toBe(ROOT);
        expect(current.parentOf("sub")).toBe("inner");
    });

    it("cutting a 1,000-deep chain of groups", async () => {
        // diagram-js's own delete recurses once per level and overflows at
        // about 2,000.
        const depth = 1_000;
        const innermost = `g${depth - 1}`;
        session = await sessionShowing(
            aStoryDocument(
                [
                    ...aGroupChain(depth, "outermost-first"),
                    {
                        id: "alice",
                        type: `${ElementType.ACTOR}${TEST_ICON_NAMES.person}`,
                        name: "",
                        x: 10 * depth,
                        y: 10 * depth,
                        width: 75,
                        height: 75,
                        parent: innermost,
                    } as unknown as ElementRecord,
                ],
                TEST_ICON_SET,
            ),
        );
        const current = session;

        current.cut(["g0", "alice"]);

        expect(current.clipboardIds()).toEqual([["g0"], ["alice"]]);
        expect(current.parentOf("g1")).toBe(ROOT);
        expect(current.parentOf(innermost)).toBe(`g${depth - 2}`);
        expect(
            current.diagram.client.export().domainStory.businessObjects,
        ).toHaveLength(depth - 1);

        current.commandStack.undo();
        expect(current.parentOf("g1")).toBe("g0");
        expect(current.parentOf("alice")).toBe(innermost);
        expect(current.commandStack.canUndo()).toBe(false);
    });
});
