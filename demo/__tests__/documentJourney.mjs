import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { URL } from "node:url";

/**
 * The journey of a host without a canvas (ADRs API-1, TST-3): plain Node
 * imports `egon-core/document` from the installed package, without a
 * bundler and without jsdom. Another entry given as the first argument runs
 * the same journey, which `egon-core/collaborative` cannot: it needs
 * diagram-js, and diagram-js a bundler.
 */
const entry = process.argv[2] ?? "egon-core/document";
const {
    checkStoryDocumentText,
    mergeDomainStoryText,
    newStoryDocumentText,
    StoryDocumentRefusal,
} = await import(entry);

assert.equal(typeof document, "undefined", "the journey runs without a page");

const story = await readFile(
    new URL("./buying-a-cinema-ticket.egn", import.meta.url),
    "utf8",
);

function edited(text, before, after) {
    assert.equal(text.split(before).length, 2, `${before} occurs once`);
    return text.replace(before, after);
}

const RELABELED = ['"name": "Moviegoer"', '"name": "Visitor"'];
const RETITLED = [
    '"title": "Buying a cinema ticket"',
    '"title": "Buying a ticket at the box office"',
];
const relabeled = edited(story, ...RELABELED);
const retitled = edited(story, ...RETITLED);

assert.equal(
    mergeDomainStoryText(story, relabeled, retitled),
    edited(relabeled, ...RETITLED),
    "both edits of the cinema story are kept",
);
assert.throws(
    () =>
        mergeDomainStoryText(
            story,
            relabeled,
            edited(story, RELABELED[0], '"name": "Cinemagoer"'),
        ),
    { name: "MergeConflictError", conflictingIds: ["shape_1001"] },
);

const created = newStoryDocumentText("Buying a cinema ticket");
assert.equal(
    mergeDomainStoryText(created, created, edited(created, ...RETITLED)),
    edited(created, ...RETITLED),
    "a new story document is a text the merge reads",
);

assert.equal(checkStoryDocumentText(created), undefined);
const refusal = checkStoryDocumentText(
    created.replace('"title": "Buying a cinema ticket"', '"title": 7'),
);
assert.ok(refusal instanceof StoryDocumentRefusal);
assert.equal(refusal.reason, "not-a-string");
assert.deepEqual(refusal.path, ["domainStory", "title"]);

console.log(
    `Validated a text merge, a new story document and a refusal through ${entry} in plain Node.`,
);
