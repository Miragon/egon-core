import type {
    ConflictingMergeFixture,
    DisjointMergeFixture,
    MergeFixtures,
} from "@miragon/modeler-api/conformance";

import { readStoryDocumentText } from "../../../../../story/domain/storyDocumentTextReader";
import base from "./merge/base.egn?raw";
import relabeledActorExternal from "./merge/relabeled-actor-and-new-activity.external.egn?raw";
import relabeledActorDraft from "./merge/relabeled-actor-and-new-activity.draft.egn?raw";
import relabeledActorMerged from "./merge/relabeled-actor-and-new-activity.merged.egn?raw";
import newTitleExternal from "./merge/new-title-and-new-scope.external.egn?raw";
import newTitleDraft from "./merge/new-title-and-new-scope.draft.egn?raw";
import newTitleMerged from "./merge/new-title-and-new-scope.merged.egn?raw";
import newIconExternal from "./merge/new-icon-and-new-palette-order.external.egn?raw";
import newIconDraft from "./merge/new-icon-and-new-palette-order.draft.egn?raw";
import newIconMerged from "./merge/new-icon-and-new-palette-order.merged.egn?raw";
import numberThreeExternal from "./merge/both-sides-number-three.external.egn?raw";
import numberThreeDraft from "./merge/both-sides-number-three.draft.egn?raw";
import numberThreeMerged from "./merge/both-sides-number-three.merged.egn?raw";
import movedExternal from "./merge/moved-and-relabeled-actor.external.egn?raw";
import movedDraft from "./merge/moved-and-relabeled-actor.draft.egn?raw";
import removedNoteExternal from "./merge/removed-and-edited-annotation.external.egn?raw";
import removedNoteDraft from "./merge/removed-and-edited-annotation.draft.egn?raw";
import removedTicketExternal from "./merge/removed-work-object-and-new-activity-to-it.external.egn?raw";
import removedTicketDraft from "./merge/removed-work-object-and-new-activity-to-it.draft.egn?raw";
import removedGroupExternal from "./merge/removed-group-and-new-member.external.egn?raw";
import removedGroupDraft from "./merge/removed-group-and-new-member.draft.egn?raw";
import twoTitlesExternal from "./merge/two-titles.external.egn?raw";
import twoTitlesDraft from "./merge/two-titles.draft.egn?raw";
import titleKeyExternal from "./merge/two-titles-and-a-key-that-spells-the-title.external.egn?raw";
import titleKeyDraft from "./merge/two-titles-and-a-key-that-spells-the-title.draft.egn?raw";
import removedIconExternal from "./merge/removed-icon-and-new-actor-with-it.external.egn?raw";
import removedIconDraft from "./merge/removed-icon-and-new-actor-with-it.draft.egn?raw";
import newArtworkExternal from "./merge/new-artwork-and-removed-icon.external.egn?raw";
import newArtworkDraft from "./merge/new-artwork-and-removed-icon.draft.egn?raw";
import removedScopeExternal from "./merge/removed-scope-and-new-domain-purity.external.egn?raw";
import removedScopeDraft from "./merge/removed-scope-and-new-domain-purity.draft.egn?raw";
import twoOriginsExternal from "./merge/two-origins.external.egn?raw";
import twoOriginsDraft from "./merge/two-origins.draft.egn?raw";
import twoPaletteOrdersBase from "./merge/two-palette-orders.base.egn?raw";
import twoPaletteOrdersExternal from "./merge/two-palette-orders.external.egn?raw";
import twoPaletteOrdersDraft from "./merge/two-palette-orders.draft.egn?raw";
import groupsInEachOtherBase from "./merge/groups-in-each-other.base.egn?raw";
import groupsInEachOtherExternal from "./merge/groups-in-each-other.external.egn?raw";
import groupsInEachOtherDraft from "./merge/groups-in-each-other.draft.egn?raw";

/**
 * The reviewed canonical texts of the text merge (ADR DOC-7), described in
 * `README.md`. Shared by the unit-tier merge spec and the browser spec that
 * imports the merged texts.
 */

export const MERGE_BASE = base;

export const DISJOINT_MERGES: readonly DisjointMergeFixture[] = [
    {
        name: "an actor relabeled outside, a new work object and activity in the draft",
        external: relabeledActorExternal,
        draft: relabeledActorDraft,
        merged: relabeledActorMerged,
    },
    {
        name: "a new title outside, a new description and point in time in the draft",
        external: newTitleExternal,
        draft: newTitleDraft,
        merged: newTitleMerged,
    },
    {
        name: "a new actor icon outside, a new palette order in the draft",
        external: newIconExternal,
        draft: newIconDraft,
        merged: newIconMerged,
    },
    {
        name: "a new activity numbered 3 on each side, both kept as written",
        external: numberThreeExternal,
        draft: numberThreeDraft,
        merged: numberThreeMerged,
    },
];

export interface ExpectedConflict extends ConflictingMergeFixture {
    /**
     * What the merge names, in code-point order: an element by its id, any
     * other value by the JSON Pointer to its field.
     */
    readonly conflictingIds: readonly string[];
    /**
     * The text both sides started from, when {@link MERGE_BASE} cannot hold
     * the conflict. The contract's merge cases take one base, so they leave
     * such a fixture out.
     */
    readonly base?: string;
}

export const CONFLICTING_MERGES: readonly ExpectedConflict[] = [
    {
        name: "an actor moved outside and relabeled in the draft",
        external: movedExternal,
        draft: movedDraft,
        conflictingIds: ["shape_customer"],
    },
    {
        name: "an annotation removed outside and its text changed in the draft",
        external: removedNoteExternal,
        draft: removedNoteDraft,
        conflictingIds: ["shape_note"],
    },
    {
        name: "a work object removed outside, a new activity to it in the draft",
        external: removedTicketExternal,
        draft: removedTicketDraft,
        conflictingIds: ["connection_pays", "shape_ticket"],
    },
    {
        name: "a group removed outside, a new member of it in the draft",
        external: removedGroupExternal,
        draft: removedGroupDraft,
        conflictingIds: ["shape_box_office", "shape_usher"],
    },
    {
        name: "two different titles",
        external: twoTitlesExternal,
        draft: twoTitlesDraft,
        conflictingIds: ["/domainStory/title"],
    },
    {
        name: "two different titles and two values of an unknown envelope field whose key spells the title's path",
        external: titleKeyExternal,
        draft: titleKeyDraft,
        conflictingIds: ["/domainStory.title", "/domainStory/title"],
    },
    {
        name: "an icon removed outside, an actor drawn with it in the draft",
        external: removedIconExternal,
        draft: removedIconDraft,
        conflictingIds: ["/iconSet/actors/System", "shape_till"],
    },
    {
        name: "new artwork for an icon outside, the icon removed in the draft",
        external: newArtworkExternal,
        draft: newArtworkDraft,
        conflictingIds: ["/iconSet/actors/System"],
    },
    {
        name: "the scope removed outside, a new domain purity in the draft",
        external: removedScopeExternal,
        draft: removedScopeDraft,
        conflictingIds: ["/domainStory/scope"],
    },
    {
        name: "two different values of one unknown envelope field",
        external: twoOriginsExternal,
        draft: twoOriginsDraft,
        conflictingIds: ["/origin"],
    },
    {
        name: "two different orders of three actor icons",
        base: twoPaletteOrdersBase,
        external: twoPaletteOrdersExternal,
        draft: twoPaletteOrdersDraft,
        conflictingIds: ["/iconSet/actors"],
    },
    {
        name: "two groups that each side put into the other",
        base: groupsInEachOtherBase,
        external: groupsInEachOtherExternal,
        draft: groupsInEachOtherDraft,
        conflictingIds: ["shape_box_office", "shape_cafe"],
    },
];

const VALID_ELEMENT = {
    id: "shape_customer",
    type: "domainStory:actorPerson",
    name: "Customer",
    x: 100,
    y: 100,
};

function storyText(businessObjects: unknown[], scope?: unknown): string {
    return JSON.stringify({
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects,
            title: "",
            description: "",
            version: "4.0.0",
            ...(scope === undefined ? {} : { scope }),
        },
    });
}

/** Texts the collaborative client's import rejects, as its parser does. */
export const INVALID_TEXTS: readonly string[] = [
    "",
    base.slice(0, base.length / 2),
    `${base}\u0000`,
    "<?xml version='1.0'?><definitions/>",
    "{}",
    storyText([{ ...VALID_ELEMENT, id: undefined }]),
    storyText([VALID_ELEMENT, VALID_ELEMENT]),
    storyText([{ ...VALID_ELEMENT, type: "bpmn:Task" }]),
    storyText([{ ...VALID_ELEMENT, x: "100" }]),
    storyText([VALID_ELEMENT], { pointInTime: 2026 }),
];

export const MERGE_FIXTURES: MergeFixtures = {
    base: MERGE_BASE,
    disjoint: [...DISJOINT_MERGES],
    conflicting: CONFLICTING_MERGES.filter(
        (fixture) => fixture.base === undefined,
    ).map(({ name, external, draft }) => ({ name, external, draft })),
    invalidTexts: [...INVALID_TEXTS],
    parse: readStoryDocumentText,
};
