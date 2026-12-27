import { describe, expect, it } from "vitest";

import {
    aFlatStory,
    aGroupChain,
    anIconSet,
    aStoryDocument,
    aStoryGraphOf,
    aStoryWithoutSequenceNumbers,
    aStoryWithSentences,
} from "../../../__tests__/builders/largeStories";
import {
    expectNearLinearGrowth,
    type GrowthCase,
} from "../../../__tests__/growth/expectNearLinearGrowth";
import { ActivitySequence, type SequencedActivity } from "../activitySequence";
import { Dictionary } from "../dictionary";
import { containerAt } from "../dropTarget";
import { resolveElementReferences } from "../elementReferences";
import type { ElementRecord } from "../elementRecord";
import { ElementType } from "../elementTypes";
import {
    assertGroupsNestWithinLimit,
    nestInGroups,
    type PreparedElement,
} from "../groupNesting";
import { GroupTree, type PlacedElement } from "../groupTree";
import { repairSequenceNumbers } from "../importRepair";
import { placedStoryOf } from "../placedStory";
import { createReplayStory } from "../replay";
import { assertNestedWithinBound } from "../jsonValue";
import { WHOLE_DOCUMENT } from "../storyDocumentField";
import { mergeStoryDocuments } from "../storyDocumentMerge";
import { formatStoryDocumentText } from "../storyDocumentText";

/**
 * Every domain pass over a story document scales with its size (ADR ARC-11):
 * one growth case per pass, each timed at four sizes up to eight times the
 * smallest (ADR TST-6). A case keeps one run of its pass small and times
 * several where one is too cheap, because a single run over tens of
 * thousands of elements grows faster than linearly from memory and garbage
 * collection alone. Timing specs run outside the mutation run, which would
 * only slow them down.
 */

const CASES: readonly GrowthCase<never>[] = [
    growthCase({
        name: "nesting a chain of groups listed innermost first",
        build: (size) =>
            aGroupChain(size, "innermost-first").map(preparedElementOf),
        pass: (elements) => nestInGroups(elements),
        from: 1_000,
        repeat: 4,
        pure: true,
    }),
    growthCase({
        name: "resolving the references of a chain of groups listed innermost first",
        build: (size) => aGroupChain(size, "innermost-first"),
        pass: (records) => resolveEveryReference(records),
        from: 1_000,
        repeat: 4,
        pure: true,
    }),
    growthCase({
        name: "resolving the references of a cycle of groups",
        build: (size) => aGroupCycle(size),
        pass: (records) => resolveEveryReference(records),
        from: 1_000,
        repeat: 4,
        pure: true,
    }),
    growthCase({
        name: "renumbering activities whose sequence numbers lie far apart",
        build: (size) => activitiesFarApart(size),
        pass: (activities) =>
            new ActivitySequence(activities).changesFor({
                type: "edited",
                activityId: "edited",
                sequenceNumber: 1,
                allowsParallelActivities: false,
            }),
        // Timed once, the renumbering reaches 10 ms only past a hundred
        // thousand activities, where the caches, not the pass, decide the
        // exponent; the gaps make a pass that visits them quadratic at any
        // size.
        from: 250,
        repeat: 50,
        pure: true,
    }),
    growthCase({
        name: "checking how deep the nested groups of an import lie",
        build: (size) => nestInGroups(chainsOfGroups(size)),
        pass: (nested) =>
            assertGroupsNestWithinLimit(nested, () => WHOLE_DOCUMENT),
        // The check builds three maps over the groups. Timed once, it
        // reaches 10 ms only past a hundred thousand groups, where cache
        // misses in those maps, not the pass, decide the exponent.
        from: 250,
        repeat: 200,
        pure: true,
    }),
    growthCase({
        name: "the sequence repair of an import",
        // The repair changes its input, so `repeat` cannot serve: each run
        // repairs sixteen stories of its own, which keeps the size of one
        // repair small, as `repeat` does for the pure passes.
        build: (size) =>
            Array.from({ length: 16 }, () =>
                aStoryWithoutSequenceNumbers(size),
            ),
        pass: (stories) => {
            for (const elements of stories) repairSequenceNumbers(elements);
        },
        // The repair keeps getting faster after the warm-up run, so a size
        // calibrated at 10 ms is timed at about 5 ms, where noise decides
        // the exponent.
        minimumTime: 25,
        from: 1_000,
    }),
    growthCase({
        name: "a dictionary built from a record and read by key",
        build: (size) => anIconSet(size).actors,
        pass: (record) => {
            const dictionary = Dictionary.fromRecord(record);
            for (const key of Object.keys(record)) dictionary.get(key);
        },
        // Timed once, the pass reaches 10 ms only at a quarter million icons,
        // where the hash tables of the record and the dictionary have left
        // the CPU caches and their misses, not the pass, decide the exponent.
        from: 250,
        repeat: 1_000,
        pure: true,
    }),
    growthCase({
        name: "the merge of two large story documents",
        build: (size) => ({
            base: aStoryDocument(aFlatStory(size)),
            // Each side relabels other elements, so nothing conflicts.
            external: aStoryDocument(relabeled(aFlatStory(size), 0)),
            draft: aStoryDocument(relabeled(aFlatStory(size), 1)),
        }),
        pass: ({ base, external, draft }) =>
            mergedWithoutConflict(base, external, draft),
        from: 1_000,
        repeat: 4,
        pure: true,
    }),
    growthCase({
        name: "the merge of the order of icons",
        build: (size) => ({
            base: aStoryDocument([], anIconSet(size)),
            // The external side adds an icon, which the merge places.
            external: aStoryDocument([], anIconSet(size + 1)),
            draft: aStoryDocument([], anIconSet(size)),
        }),
        pass: ({ base, external, draft }) =>
            mergedWithoutConflict(base, external, draft),
        repeat: 2,
        pure: true,
    }),
    // Grown in elements only: V8 lists the keys of an object with hundreds
    // of thousands of fields, such as an icon dictionary that large, in time
    // that grows faster than linearly, and both passes list them once.
    growthCase({
        name: "writing the canonical text",
        build: (size) => aStoryDocument(aFlatStory(size)),
        pass: (document) => formatStoryDocumentText(document),
    }),
    growthCase({
        name: "checking the nesting of a story document",
        build: (size) => aStoryDocument(aFlatStory(size)),
        pass: (document) => assertNestedWithinBound(document),
        repeat: 64,
        pure: true,
    }),
    growthCase({
        name: "building a replay",
        build: (size) => aStoryGraphOf(aStoryWithSentences(size)),
        pass: (graph) => createReplayStory(graph),
        from: 1_000,
        repeat: 8,
        pure: true,
    }),
    growthCase({
        name: "placing a chain of nested groups",
        build: (size) => aStoryGraphOf(aGroupChain(size, "outermost-first")),
        pass: (graph) => placedStoryOf(graph),
        // Each placing builds one object per element. At sizes one placing
        // takes long enough to time, the CPU caches and the garbage
        // collector decide the exponent, not the pass; many placings of a small
        // chain keep them out.
        from: 250,
        repeat: 200,
        pure: true,
    }),
    growthCase({
        name: "finding the group at a point in a chain of nested groups",
        build: (size) => aPlacedChainWithMembers(size).background,
        pass: (background) => containerAt(background, { x: 50, y: 50 }),
        // As for placing.
        from: 250,
        repeat: 200,
        pure: true,
    }),
    growthCase({
        name: "keeping the members of a chain of removed groups",
        build: (size) => aPlacedChainWithMembers(size),
        pass: ({ background, innerGroupIds }) =>
            new GroupTree(background).membersKeptOnRemoval(innerGroupIds),
        // As for placing.
        from: 250,
        repeat: 200,
        pure: true,
    }),
    growthCase({
        name: "judging every group of a chain moved as a whole",
        build: (size) => {
            const { background, innerGroupIds } = aPlacedChainWithMembers(size);
            return { tree: new GroupTree(background), innerGroupIds };
        },
        pass: ({ tree, innerGroupIds }) =>
            tree.membersTakenIn({ changedIds: innerGroupIds, shiftedIds: [] }),
    }),
    growthCase({
        name: "a group deep in a chain taking in the elements it covers",
        build: (size) => aChainWhoseInnermostGroupCovers(size),
        pass: ({ tree, innermostId }) =>
            tree.membersTakenIn({ changedIds: [innermostId], shiftedIds: [] }),
        snapshot: ({ background }) => JSON.stringify(background),
        // The chain grows with the elements, so it has to stay within the
        // nesting limit at both sizes, and a group past the limit takes in
        // nothing.
        from: 250,
        repeat: 200,
        pure: true,
    }),
];

describe("a domain pass over a story document grows near-linearly", () => {
    it("runs where the harness can collect garbage between its runs", () => {
        expect(typeof (globalThis as { gc?: unknown }).gc).toBe("function");
    });

    it.for(CASES.map((growth) => [growth.name, growth] as const))(
        "%s",
        { timeout: 120_000 },
        async ([, growth]) => {
            await expectNearLinearGrowth(growth);
        },
    );
});

/** Lets one list hold cases of different inputs. */
function growthCase<Input>(growth: GrowthCase<Input>): GrowthCase<never> {
    return growth as unknown as GrowthCase<never>;
}

function preparedElementOf(record: ElementRecord): PreparedElement {
    const { x, y, width, height } = record as unknown as Record<string, number>;
    return { record, id: record.id, type: record.type, x, y, width, height };
}

/**
 * `size` groups in chains of 1,000, each group lying in the one before it,
 * so every chain reaches the nesting limit and none passes it.
 */
function chainsOfGroups(size: number): PreparedElement[] {
    return aGroupChain(size, "outermost-first").map((record, level) =>
        preparedElementOf(
            level % 1000 === 0
                ? ({ ...record, parent: undefined } as ElementRecord)
                : record,
        ),
    );
}

/** Asks for the group of every record and for every reference it misses. */
function resolveEveryReference(records: readonly ElementRecord[]): void {
    const references = resolveElementReferences(records);
    for (const record of records) {
        references.groupOf(record.id);
        references.unresolvedReferencesOf(record);
    }
}

/** `size` groups, each lying in the one before it, `g0` in the last. */
function aGroupCycle(size: number): ElementRecord[] {
    return aGroupChain(size, "outermost-first").map((record, level) =>
        level === 0
            ? ({ ...record, parent: `g${size - 1}` } as ElementRecord)
            : record,
    );
}

/**
 * `size` numbered activities, the gaps between their sequence numbers as
 * large as `size`, and one more without a sequence number. A pass that
 * visited every sequence number up to the largest would grow with its square.
 */
function activitiesFarApart(size: number): SequencedActivity[] {
    const activities: SequencedActivity[] = Array.from(
        { length: size },
        (_, index) => ({
            id: `activity_${index}`,
            sourceType: ElementType.ACTOR + "Person",
            sequenceNumber: (index + 1) * size,
        }),
    );
    activities.push({ id: "edited", sourceType: ElementType.ACTOR + "Person" });
    return activities;
}

/** Every other element, starting at `first`, gets a label of its own. */
function relabeled(
    elements: readonly ElementRecord[],
    first: number,
): ElementRecord[] {
    return elements.map((element, index) =>
        index % 2 === first ? { ...element, name: `label ${index}` } : element,
    );
}

function mergedWithoutConflict(
    ...[base, external, draft]: Parameters<typeof mergeStoryDocuments>
): void {
    const { conflictingIds } = mergeStoryDocuments(base, external, draft);
    if (conflictingIds) {
        throw new Error(`the merge conflicts on ${conflictingIds.join(", ")}`);
    }
}

/**
 * A chain of `depth` groups, `g0` outermost, each holding an actor beside the
 * next group; removing every group but `g0` keeps every actor in `g0`.
 */
function aPlacedChainWithMembers(depth: number): {
    readonly background: PlacedElement;
    readonly innerGroupIds: readonly string[];
} {
    let inner: PlacedElement | undefined;
    for (let level = depth - 1; level >= 0; level--) {
        const bounds = {
            x: 10 * level,
            y: 10 * level,
            width: 20 * (depth - level) + 100,
            height: 20 * (depth - level) + 100,
        };
        const actor: PlacedElement = {
            id: `actor_${level}`,
            type: ElementType.ACTOR + "Person",
            bounds: { x: bounds.x + 5, y: bounds.y + 5, width: 1, height: 1 },
            contents: [],
        };
        inner = {
            id: `g${level}`,
            type: ElementType.GROUP,
            bounds,
            contents: inner ? [actor, inner] : [actor],
        };
    }
    return {
        background: { id: "background", type: "", contents: [inner!] },
        innerGroupIds: Array.from(
            { length: depth - 1 },
            (_, index) => `g${index + 1}`,
        ),
    };
}

/**
 * A chain of `size / 16` groups, `g0` outermost, whose innermost group lies
 * beside `size` actors that it covers, so judging that group takes every one
 * of them in.
 */
function aChainWhoseInnermostGroupCovers(size: number): {
    readonly background: PlacedElement;
    readonly tree: GroupTree;
    readonly innermostId: string;
} {
    const depth = Math.max(2, Math.floor(size / 16));
    const bounds = (level: number) => ({
        x: 10 * level,
        y: 10 * level,
        width: 20 * (depth - level) + 100,
        height: 20 * (depth - level) + 100,
    });
    const innermost = bounds(depth - 1);
    const covered = Array.from({ length: size }, (_, index): PlacedElement => ({
        id: `covered_${index}`,
        type: ElementType.ACTOR + "Person",
        bounds: { x: innermost.x + 5, y: innermost.y + 5, width: 1, height: 1 },
        contents: [],
    }));
    let inner: PlacedElement = {
        id: `g${depth - 1}`,
        type: ElementType.GROUP,
        bounds: innermost,
        contents: [],
    };
    for (let level = depth - 2; level >= 0; level--) {
        inner = {
            id: `g${level}`,
            type: ElementType.GROUP,
            bounds: bounds(level),
            contents: level === depth - 2 ? [inner, ...covered] : [inner],
        };
    }
    const background = { id: "background", type: "", contents: [inner] };
    return {
        background,
        tree: new GroupTree(background),
        innermostId: `g${depth - 1}`,
    };
}
