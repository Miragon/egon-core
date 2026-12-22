import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Selection from "diagram-js/lib/features/selection/Selection";
import { afterEach, describe, expect, it } from "vitest";

import { aStoryDocument, aStoryWithSentences } from "./builders/largeStories";
import {
    expectNearLinearGrowth,
    type GrowthCase,
} from "./growth/expectNearLinearGrowth";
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

/** One client per size, drawn once, outside the timer. */
class Clients {
    private readonly bySize = new Map<number, TestDiagram>();

    async showing(sentences: number): Promise<TestDiagram> {
        let diagram = this.bySize.get(sentences);
        if (!diagram) {
            diagram = await createTestDiagram();
            diagram.client.import(
                aStoryDocument(aStoryWithSentences(sentences), TEST_ICON_SET),
            );
            this.bySize.set(sentences, diagram);
        }
        return diagram;
    }

    cleanup(): void {
        this.bySize.forEach((diagram) => diagram.cleanup());
        this.bySize.clear();
    }
}

const clients = new Clients();

afterEach(() => clients.cleanup());

interface SelectionServices {
    readonly editorActions: EditorActions;
    readonly selection: Selection;
}

async function selectionOf(sentences: number): Promise<SelectionServices> {
    const { services } = await clients.showing(sentences);
    return {
        editorActions: services.get<EditorActions>("editorActions"),
        selection: services.get<Selection>("selection"),
    };
}

const CASES: readonly GrowthCase<never>[] = [
    growthCase({
        name: "selecting every element",
        build: async (sentences: number) => {
            const services = await selectionOf(sentences);
            services.selection.select([]);
            return services;
        },
        pass: ({ editorActions }) =>
            editorActions.trigger("selectElements", {}),
    }),
    growthCase({
        name: "clearing a selection of every element",
        build: async (sentences: number) => {
            const services = await selectionOf(sentences);
            services.editorActions.trigger("selectElements", {});
            return services;
        },
        pass: ({ selection }) => selection.select([]),
    }),
];

describe("selecting and deselecting many elements grows near-linearly", () => {
    it("selects every element but the root", async () => {
        const { editorActions, selection } = await selectionOf(3);

        editorActions.trigger("selectElements", {});

        // Three sentences: an actor, an activity and a work object each.
        expect(selection.get()).toHaveLength(9);
    });

    it.for(CASES.map((growth) => [growth.name, growth] as const))(
        "%s",
        { timeout: 300_000 },
        async ([, growth]) => {
            // A canvas of more sentences would take gigabytes of memory.
            await expectNearLinearGrowth({
                from: 64,
                largestSize: 8_192,
                ...growth,
            });
        },
    );
});

/** Lets one list hold cases of different inputs. */
function growthCase<Input>(growth: GrowthCase<Input>): GrowthCase<never> {
    return growth as unknown as GrowthCase<never>;
}
