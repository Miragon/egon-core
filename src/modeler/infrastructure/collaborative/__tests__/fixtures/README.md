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

## The text merge

`merge/` holds the canonical texts of the text merge (ADR DOC-7), which
`mergeFixtures.ts` hands to the contract's merge cases (laws M1–M5) and to
`TextMerge.browser.spec.ts`. Every file starts from `merge/base.egn`: two
actors, the cashier in the box office group, a ticket, two numbered
activities, an annotation and its annotation link, title, description and
scope, and an icon set with the actor icons `Person` and `System` and the
work-object icon `Document`.

| Files                                          | Outside                                   | Draft                                         | Merge                                 |
| ---------------------------------------------- | ----------------------------------------- | --------------------------------------------- | ------------------------------------- |
| `relabeled-actor-and-new-activity.*`           | the cashier gets a new label              | a work object and an activity numbered 3      | both                                  |
| `new-title-and-new-scope.*`                    | a new title                               | a new description and point in time           | both                                  |
| `new-icon-and-new-palette-order.*`             | the actor icon `Cashier` after `System`   | the actor palette reordered to System, Person | System, Cashier, Person               |
| `both-sides-number-three.*`                    | a work object and an activity numbered 3  | another work object and activity numbered 3   | both, each numbered 3                 |
| `moved-and-relabeled-actor.*`                  | the customer moved                        | the customer gets a new label                 | conflict: the customer                |
| `removed-and-edited-annotation.*`              | the annotation and its link removed       | the annotation's text changed                 | conflict: the annotation              |
| `removed-work-object-and-new-activity-to-it.*` | the ticket and its connections removed    | a new activity to the ticket                  | conflict: the activity and the ticket |
| `removed-group-and-new-member.*`               | the box office removed, the cashier moved | a new member of the box office                | conflict: the member and the group    |
| `two-titles.*`                                 | a new title                               | another new title                             | conflict: `/domainStory/title`        |
| `two-titles-and-a-key-that-spells-the-title.*` | a new title and a `domainStory.title` key | another title and another value of that key   | conflict: the title and the field     |
| `removed-icon-and-new-actor-with-it.*`         | the `System` icon removed                 | an actor drawn with `System`                  | conflict: the icon and the actor      |
| `new-artwork-and-removed-icon.*`               | new artwork for the `System` icon         | the `System` icon removed                     | conflict: `/iconSet/actors/System`    |
| `removed-scope-and-new-domain-purity.*`        | the scope removed                         | the domain purity set to digitalized          | conflict: `/domainStory/scope`        |
| `two-origins.*`                                | the unknown envelope field `origin`       | another value of `origin`                     | conflict: `/origin`                   |
| `two-palette-orders.*`                         | the actor icons System, Person, Usher     | the actor icons Person, Usher, System         | conflict: `/iconSet/actors`           |
| `groups-in-each-other.*`                       | the box office put into the cafe          | the cafe put into the box office              | conflict: both groups                 |

Two different reorderings need three icons that both sides share with the
base, and a cycle needs two groups in the base, so `two-palette-orders` and
`groups-in-each-other` bring their own `.base.egn`: `merge/base.egn` with the
actor icon `Usher` after `System`, and with a second, empty group, the cafe.
The contract's merge cases take one base and leave these two out;
`mergeDomainStoryText.spec.ts` checks what they name, and
`TextMerge.browser.spec.ts` checks their texts.

The documents were built with the `aStory` builder, with each side's edit
and each merge applied by hand, and written by `formatStoryDocumentText`;
the later conflicting texts were written the same way from the parsed
`merge/base.egn`. No merge was computed by the merge under test. Every byte was reviewed
against the base. `TextMerge.browser.spec.ts` checks that each file imports
into the collaborative client without a warning and exports to the same
bytes.
