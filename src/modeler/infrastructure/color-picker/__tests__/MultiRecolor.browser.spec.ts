import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";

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
import type { ColorPickerProvider } from "../../../service/ColorPickerProvider";

/**
 * Recoloring a selection through the color picker is one undo step, and a
 * recolor that changes nothing is none (ADR EDT-5). Browser tier: every case
 * imports a story and recolors through diagram-js commands (ADR TST-2).
 */

const PICKED = "#8844cc";

function recolorStory(colors: {
    alice?: string;
    bob?: string;
    note?: string;
}): DomainStoryDocument {
    return aStory()
        .actor("alice", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 100, y: 100 },
            ...(colors.alice ? { color: colors.alice } : {}),
        })
        .actor("bob", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 400, y: 100 },
            ...(colors.bob ? { color: colors.bob } : {}),
        })
        .annotation("note", {
            text: "only on Mondays",
            annotates: "alice",
            at: { x: 100, y: 300 },
        })
        .toDocument(TEST_ICON_SET);
}

/**
 * A provider that answers every request at once with one color, or with the
 * color the request offers. The client disposes a handle once it has applied
 * the answer.
 */
function answeringProvider({ echoOffered = false } = {}): {
    provider: ColorPickerProvider;
    answerWith(color: string): void;
    disposed(): number;
} {
    let answer = PICKED;
    let disposed = 0;
    return {
        provider: (request) => ({
            result: Promise.resolve(echoOffered ? request.color : answer),
            dispose: () => {
                disposed++;
            },
        }),
        answerWith: (color) => {
            answer = color;
        },
        disposed: () => disposed,
    };
}

interface Session {
    readonly diagram: TestDiagram;
    readonly commandStack: CommandStack;
    colorOf(id: string): string | undefined;
    recolor(ids: readonly string[]): Promise<void>;
}

async function sessionShowing(
    story: DomainStoryDocument,
    picker: ReturnType<typeof answeringProvider>,
): Promise<Session> {
    const diagram = await createTestDiagram({ colorPicker: picker.provider });
    diagram.client.import(story);
    const get = <T>(token: string): T => diagram.services.get<T>(token);
    const registry = get<ElementRegistry>("elementRegistry");
    const commandStack = get<CommandStack>("commandStack");
    commandStack.clear();
    return {
        diagram,
        commandStack,
        colorOf: (id) =>
            (registry.get(id) as Element).businessObject.pickedColor,
        recolor: async (ids) => {
            get<Selection>("selection").select(
                ids.map((id) => registry.get(id) as Element),
            );
            const answered = picker.disposed() + 1;
            diagram.container
                .querySelector<HTMLElement>(
                    '.djs-context-pad.open [data-action="colorChange"]',
                )!
                .click();
            await vi.waitFor(() => expect(picker.disposed()).toBe(answered));
        },
    };
}

describe("recoloring a selection", () => {
    let session: Session | undefined;

    afterEach(() => {
        session?.diagram.cleanup();
        session = undefined;
    });

    it("recolors every selected element in one undo step", async () => {
        const picker = answeringProvider();
        session = await sessionShowing(recolorStory({}), picker);
        const current = session;
        const storyChanged = vi.fn();
        current.diagram.client.on("story.changed", storyChanged);

        await current.recolor(["alice", "bob", "note"]);
        await current.diagram.events.flush();

        expect(
            ["alice", "bob", "note", "annotation_link_1"].map(current.colorOf),
        ).toEqual([PICKED, PICKED, PICKED, PICKED]);
        expect(storyChanged).toHaveBeenCalledTimes(1);

        current.commandStack.undo();
        expect(
            ["alice", "bob", "note", "annotation_link_1"].map(current.colorOf),
        ).toEqual([undefined, undefined, undefined, undefined]);
        expect(current.commandStack.canUndo()).toBe(false);

        current.commandStack.redo();
        expect(["alice", "bob", "note"].map(current.colorOf)).toEqual([
            PICKED,
            PICKED,
            PICKED,
        ]);
        expect(current.commandStack.canRedo()).toBe(false);
    });

    it("adds no undo step when the elements already have the picked color", async () => {
        const picker = answeringProvider();
        session = await sessionShowing(
            recolorStory({ alice: PICKED, bob: PICKED }),
            picker,
        );
        const current = session;

        await current.diagram.events.none("story.changed", () =>
            current.recolor(["alice", "bob"]),
        );

        expect(current.commandStack.canUndo()).toBe(false);
    });

    it("adds no undo step when uncolored elements are recolored to the default", async () => {
        const picker = answeringProvider();
        picker.answerWith("#000000");
        session = await sessionShowing(recolorStory({}), picker);
        const current = session;

        await current.diagram.events.none("story.changed", () =>
            current.recolor(["alice", "bob"]),
        );

        expect(current.commandStack.canUndo()).toBe(false);
        expect(current.colorOf("alice")).toBeUndefined();
    });

    // A host that applies the color it was offered, untouched.
    it.each(["#ff000081", "#E92323FF"])(
        "adds no undo step when the picker hands back the color %s it was offered",
        async (stored) => {
            const picker = answeringProvider({ echoOffered: true });
            session = await sessionShowing(
                recolorStory({ alice: stored }),
                picker,
            );
            const current = session;

            await current.diagram.events.none("story.changed", () =>
                current.recolor(["alice"]),
            );

            expect(current.commandStack.canUndo()).toBe(false);
            expect(current.colorOf("alice")).toBe(stored);
        },
    );

    it("recolors only the elements whose color changes, in one undo step", async () => {
        const picker = answeringProvider();
        session = await sessionShowing(
            recolorStory({ alice: PICKED, bob: "#112233" }),
            picker,
        );
        const current = session;

        await current.recolor(["alice", "bob"]);

        expect(["alice", "bob"].map(current.colorOf)).toEqual([PICKED, PICKED]);
        current.commandStack.undo();
        expect(["alice", "bob"].map(current.colorOf)).toEqual([
            PICKED,
            "#112233",
        ]);
        expect(current.commandStack.canUndo()).toBe(false);
    });
});
