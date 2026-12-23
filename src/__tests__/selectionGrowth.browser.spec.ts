import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Selection from "diagram-js/lib/features/selection/Selection";
import { afterEach, describe, expect, it } from "vitest";

import { aStoryDocument, aStoryWithSentences } from "./builders/largeStories";
import {
    describeCanvasGrowth,
    growthCase,
} from "./growth/canvasGrowth";
import {
    createTestDiagram,
    type TestDiagram,
} from "./helpers/createTestDiagram";
import { TEST_ICON_SET } from "./helpers/testIconSet";

/**
 * Selecting every element of a domain story and clearing that selection
 * scale with the number of elements (ADR ARC-11). Browser tier, because the
 * selection marks the graphics of a real diagram-js canvas, and diagram-js's
 * bendpoints, outlines and context pad answer each mark (ADR TST-2).
 */

interface SelectionServices {
    readonly editorActions: EditorActions;
    readonly selection: Selection;
}

function selectionServices({ services }: TestDiagram): SelectionServices {
    return {
        editorActions: services.get<EditorActions>("editorActions"),
        selection: services.get<Selection>("selection"),
    };
}

describe("selecting every element", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => diagram?.cleanup());

    it("selects every element but the root", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(
            aStoryDocument(aStoryWithSentences(3), TEST_ICON_SET),
        );
        const { editorActions, selection } = selectionServices(diagram);

        editorActions.trigger("selectElements", {});

        // Three sentences: an actor, an activity and a work object each.
        expect(selection.get()).toHaveLength(9);
    });
});

describeCanvasGrowth("selecting and deselecting many elements", (clients) => [
    growthCase({
        // One case, so each canvas is drawn once: drawing takes far longer
        // than the passes timed on it.
        name: "selecting every element and clearing that selection",
        build: async (sentences) =>
            selectionServices(
                await clients.showing(sentences, aStoryWithSentences),
            ),
        pass: ({ editorActions, selection }) => {
            editorActions.trigger("selectElements", {});
            selection.select([]);
        },
        // A lookup among all selected connections costs as much as the rest
        // of the selection only from about a thousand sentences on, so
        // smaller sizes barely tell it from a linear pass.
        from: 1_024,
        // A canvas of more sentences would take gigabytes of memory.
        largestSize: 8_192,
    }),
]);
