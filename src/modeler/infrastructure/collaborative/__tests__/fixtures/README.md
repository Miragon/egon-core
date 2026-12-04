# Canonical texts of the collaborative client

The canonical texts the conformance kit holds the collaborative client to
(contract law L2: an import followed by an export returns them byte for byte).
Self-authored for this repository and therefore GPL-3.0-compatible.

| File                         | Content                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `buying-a-cinema-ticket.egn` | Two actors, a work object, two numbered activities, a group with a member, an annotation and its annotation link, title, description and scope. |
| `filing-an-invoice.egn`      | One actor, one work object and one numbered activity, no scope.                                                                                 |

## How they were made

Each file was written by hand as an EGN 4.0.0 story document, imported into the
collaborative client and exported again. The export was reviewed against the
element rules of ADR DOC-1 before it was checked in: elements sorted by id,
group membership as `parent`, `"number"` only on activities, no
`pickedColor`, no `children`, `$type`, `$descriptor` or `di`.

The bytes are the canonical text of ADR DOC-5, written by
`formatStoryDocumentText` in `src/story/domain/storyDocumentText.ts`: a
two-space indent, the known fields of each level in a fixed order and one
trailing newline. Regenerate a file only through that function, and review
every changed byte before checking it in. The files end in `.egn`, so
Prettier leaves their bytes alone, `.gitattributes` keeps checkouts from
converting their line endings and `.editorconfig` keeps the one final
newline.
