import { describe, expect, it } from "vitest";

import { mergeStoryDocuments } from "../storyDocumentMerge";
import type { DomainStoryDocument } from "../DomainStoryDocument";
import { aStory } from "../../../__tests__/builders/aStory";

/**
 * The three-way merge of story documents (ADR DOC-7). Every expected merge is
 * a worked example: both sides' edits applied to the base by hand.
 */

type ElementRecord = Record<string, unknown> & {
    id: string;
    type?: unknown;
    name?: unknown;
    text?: unknown;
    x?: unknown;
    y?: unknown;
    parent?: unknown;
};

interface EditableStory {
    [field: string]: unknown;
    iconSet: {
        [field: string]: unknown;
        name: string;
        actors: Record<string, string>;
        workObjects: Record<string, string>;
    };
    domainStory: {
        [field: string]: unknown;
        businessObjects: ElementRecord[];
        title: string;
        description: string;
        version: string;
        scope?: Record<string, unknown> | null;
    };
}

const PERSON = "<svg>person</svg>";
const SYSTEM = "<svg>system</svg>";
const DOCUMENT = "<svg>document</svg>";
const TICKET = "<svg>ticket</svg>";

/**
 * Customer buys a ticket (1), the cashier in the box office hands it over (2),
 * and a note on the ticket says "Cash only".
 */
const BASE: DomainStoryDocument = aStory()
    .titled("Buying a cinema ticket")
    .described("At the box office")
    .scoped({
        granularity: "coarse-grained",
        pointInTime: "as-is",
    })
    .actor("customer", { label: "Customer" })
    .actor("cashier", { label: "Cashier" })
    .workObject("ticket", { label: "Ticket" })
    .activity("customer", "ticket", { id: "buys", label: "buys", number: 1 })
    .activity("cashier", "ticket", {
        id: "hands_over",
        label: "hands over",
        number: 2,
    })
    .group(["cashier"], { id: "box_office", label: "Box office" })
    .annotation("note", { text: "Cash only", annotates: "ticket" })
    .toDocument({
        name: "Cinema",
        actors: { Person: PERSON, System: SYSTEM },
        workObjects: { Document: DOCUMENT },
    });

function edited(
    document: DomainStoryDocument,
    ...edits: ((story: EditableStory) => void)[]
): DomainStoryDocument {
    const story = structuredClone(document) as unknown as EditableStory;
    edits.forEach((edit) => edit(story));
    return story as unknown as DomainStoryDocument;
}

function elementOf(story: EditableStory, id: string): ElementRecord {
    const element = story.domainStory.businessObjects.find(
        (candidate) => candidate.id === id,
    );
    if (!element) throw new Error(`no element ${id}`);
    return element;
}

function removeElements(...ids: string[]) {
    return (story: EditableStory) => {
        story.domainStory.businessObjects =
            story.domainStory.businessObjects.filter(
                (element) => !ids.includes(element.id),
            );
    };
}

function addElement(element: ElementRecord) {
    return (story: EditableStory) => {
        story.domainStory.businessObjects.push(structuredClone(element));
    };
}

const moveCustomer = (story: EditableStory) => {
    elementOf(story, "customer").x = 120;
    elementOf(story, "customer").y = 260;
};
const relabelCustomer = (story: EditableStory) => {
    elementOf(story, "customer").name = "Moviegoer";
};
const relabelCashier = (story: EditableStory) => {
    elementOf(story, "cashier").name = "Box office clerk";
};
const retitle = (title: string) => (story: EditableStory) => {
    story.domainStory.title = title;
};
const redescribe = (description: string) => (story: EditableStory) => {
    story.domainStory.description = description;
};

/** EDT-6: the cashier, the only member, moves to the background. */
const removeBoxOffice = (story: EditableStory) => {
    removeElements("box_office")(story);
    delete elementOf(story, "cashier")["parent"];
};

/** Deleting an element deletes the connections that end at it. */
const removeTicket = removeElements(
    "ticket",
    "buys",
    "hands_over",
    "annotation_link_1",
);

const removeCustomer = removeElements("customer", "buys");

const popcorn: ElementRecord = {
    id: "popcorn",
    type: "domainStory:workObjectDocument",
    name: "Popcorn",
    x: 500,
    y: 300,
    width: 75,
    height: 75,
};

function activity(
    id: string,
    source: string,
    target: string,
    number: number | null,
): ElementRecord {
    return {
        id,
        type: "domainStory:activity",
        name: id,
        number,
        source,
        target,
        waypoints: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
        ],
    };
}

function inIdOrder(document: DomainStoryDocument): DomainStoryDocument {
    return edited(document, (story) => {
        story.domainStory.businessObjects.sort((left, right) =>
            left.id < right.id ? -1 : 1,
        );
    });
}

function mergedOf(
    base: DomainStoryDocument,
    external: DomainStoryDocument,
    draft: DomainStoryDocument,
): DomainStoryDocument | undefined {
    const result = mergeStoryDocuments(base, external, draft);
    expect(result.conflictingIds).toBeUndefined();
    return result.merged;
}

function conflictsOf(
    base: DomainStoryDocument,
    external: DomainStoryDocument,
    draft: DomainStoryDocument,
): readonly string[] | undefined {
    const result = mergeStoryDocuments(base, external, draft);
    expect(result.merged).toBeUndefined();
    return result.conflictingIds;
}

/** Both orders of the sides give the same conflict (M3 is symmetric). */
function expectConflict(
    external: DomainStoryDocument,
    draft: DomainStoryDocument,
    conflictingIds: readonly string[],
): void {
    expect(conflictsOf(BASE, external, draft)).toEqual(conflictingIds);
    expect(conflictsOf(BASE, draft, external)).toEqual(conflictingIds);
}

/** Both orders of the sides give the same document. */
function expectMerged(
    external: DomainStoryDocument,
    draft: DomainStoryDocument,
    expected: DomainStoryDocument,
): void {
    expect(mergedOf(BASE, external, draft)).toEqual(inIdOrder(expected));
    expect(mergedOf(BASE, draft, external)).toEqual(inIdOrder(expected));
}

/**
 * Adds `length` groups `<prefix>0`, `<prefix>1`, …, each lying in the one
 * before, and `<prefix>0` in `outermostGroupId`.
 */
function addGroupChain(
    prefix: string,
    length: number,
    outermostGroupId?: string,
) {
    return (story: EditableStory) => {
        for (let level = 0; level < length; level++) {
            const groupId =
                level === 0 ? outermostGroupId : `${prefix}${level - 1}`;
            story.domainStory.businessObjects.push({
                id: `${prefix}${level}`,
                type: "domainStory:group",
                name: "",
                x: 0,
                y: 400,
                width: 300,
                height: 200,
                ...(groupId === undefined ? {} : { parent: groupId }),
            });
        }
    };
}

function moveIntoGroup(id: string, groupId: string) {
    return (story: EditableStory) => {
        elementOf(story, id).parent = groupId;
    };
}

function deepFreeze<T>(value: T): T {
    if (typeof value === "object" && value !== null) {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }
    return value;
}

describe("merging story documents (ADR DOC-7)", () => {
    describe("M1: a side that changed nothing", () => {
        const changedSide = edited(
            BASE,
            moveCustomer,
            retitle("At the cinema"),
            addElement(popcorn),
            removeElements("note", "annotation_link_1"),
        );

        it("keeps the draft when the outside is unchanged", () => {
            expect(mergedOf(BASE, BASE, changedSide)).toEqual(
                inIdOrder(changedSide),
            );
        });

        it("takes the outside when the draft is unchanged", () => {
            expect(mergedOf(BASE, changedSide, BASE)).toEqual(
                inIdOrder(changedSide),
            );
        });

        it("keeps the same change on both sides once", () => {
            expect(mergedOf(BASE, changedSide, changedSide)).toEqual(
                inIdOrder(changedSide),
            );
        });
    });

    describe("M1 on a reference a side's own text leaves unresolved, as the import reads it", () => {
        /** The base and a draft that only retitled it, merged as M1 asks. */
        function expectM1(base: DomainStoryDocument): void {
            const draft = edited(base, retitle("After"));
            expect(mergedOf(base, base, draft)).toEqual(inIdOrder(draft));
            expect(mergedOf(draft, draft, draft)).toEqual(inIdOrder(draft));
            expect(mergedOf(base, draft, base)).toEqual(inIdOrder(draft));
        }

        it.each([
            { what: "a missing element", parent: "shape_gone" },
            { what: "an empty id", parent: "" },
            { what: "its own id", parent: "buys" },
            { what: "a group", parent: "box_office" },
        ])(
            "reads the parent of an activity that names $what as no reference",
            ({ parent }) => {
                expectM1(
                    edited(BASE, (story) => {
                        elementOf(story, "buys").parent = parent;
                    }),
                );
            },
        );

        it("reads an empty parent of an element that is no connection as the root", () => {
            expectM1(
                edited(BASE, (story) => {
                    elementOf(story, "customer").parent = "";
                }),
            );
        });

        it("keeps an element whose parent every side leaves naming a missing element", () => {
            expectM1(
                edited(BASE, (story) => {
                    elementOf(story, "cashier").parent = "shape_gone";
                }),
            );
        });

        it("keeps a connection whose end every side leaves naming a missing element", () => {
            expectM1(
                edited(
                    BASE,
                    addElement(activity("pays", "customer", "gone", 3)),
                ),
            );
        });

        it("takes an outside text that removed a group but left its member in it", () => {
            const removedGroupOnly = edited(BASE, removeElements("box_office"));
            expect(mergedOf(BASE, removedGroupOnly, BASE)).toEqual(
                inIdOrder(removedGroupOnly),
            );
            expect(mergedOf(BASE, BASE, removedGroupOnly)).toEqual(
                inIdOrder(removedGroupOnly),
            );
        });
    });

    describe("elements: rule 1, one element is merged as a whole", () => {
        it("keeps changes to different elements from both sides", () => {
            expectMerged(
                edited(BASE, moveCustomer),
                edited(BASE, relabelCashier),
                edited(BASE, moveCustomer, relabelCashier),
            );
        });

        it("keeps an element each side added", () => {
            const drink = { ...popcorn, id: "drink", name: "Drink" };
            expectMerged(
                edited(BASE, addElement(popcorn)),
                edited(BASE, addElement(drink)),
                edited(BASE, addElement(popcorn), addElement(drink)),
            );
        });

        it("removes an element one side removed and the other left alone", () => {
            const removeNote = removeElements("note", "annotation_link_1");
            expectMerged(
                edited(BASE, removeNote),
                edited(BASE, relabelCashier),
                edited(BASE, removeNote, relabelCashier),
            );
        });

        it("removes an element both sides removed", () => {
            const removeNote = removeElements("note", "annotation_link_1");
            expectMerged(
                edited(BASE, removeNote),
                edited(BASE, removeNote, relabelCashier),
                edited(BASE, removeNote, relabelCashier),
            );
        });

        it("keeps an element both sides added alike once", () => {
            expectMerged(
                edited(BASE, addElement(popcorn)),
                edited(BASE, addElement(popcorn), relabelCashier),
                edited(BASE, addElement(popcorn), relabelCashier),
            );
        });

        it("compares records by value, not by the order of their fields", () => {
            const reordered = edited(BASE, (story) => {
                const customer = elementOf(story, "customer");
                const reversed = Object.fromEntries(
                    Object.entries(customer).reverse(),
                ) as ElementRecord;
                story.domainStory.businessObjects = [
                    reversed,
                    ...story.domainStory.businessObjects.filter(
                        (element) => element.id !== "customer",
                    ),
                ];
            });
            expectMerged(
                reordered,
                edited(BASE, relabelCashier),
                edited(BASE, relabelCashier),
            );
        });

        it("conflicts on a move on one side and a new label on the other, naming the element", () => {
            expectConflict(
                edited(BASE, moveCustomer),
                edited(BASE, relabelCustomer),
                ["customer"],
            );
        });

        it("conflicts on two different labels of one element", () => {
            expectConflict(
                edited(BASE, relabelCustomer),
                edited(BASE, (story) => {
                    elementOf(story, "customer").name = "Guest";
                }),
                ["customer"],
            );
        });

        it("conflicts on a change against a removal", () => {
            const removeNote = removeElements("note", "annotation_link_1");
            expectConflict(
                edited(BASE, removeNote),
                edited(BASE, (story) => {
                    elementOf(story, "note").text = "Cards too";
                }),
                ["note"],
            );
        });

        it("conflicts on one id that both sides added with different records", () => {
            expectConflict(
                edited(BASE, addElement(popcorn)),
                edited(BASE, addElement({ ...popcorn, name: "Nachos" })),
                ["popcorn"],
            );
        });

        it("conflicts on a change of an element's unknown field against a move", () => {
            expectConflict(
                edited(BASE, (story) => {
                    elementOf(story, "customer")["externalId"] = "crm-7";
                }),
                edited(BASE, moveCustomer),
                ["customer"],
            );
        });

        it("names every conflicting element once, in code-point order", () => {
            expectConflict(
                edited(BASE, moveCustomer, relabelCashier),
                edited(BASE, relabelCustomer, (story) => {
                    elementOf(story, "cashier").name = "Clerk";
                }),
                ["cashier", "customer"],
            );
        });

        it("lists the merged elements in the code-point order of their ids", () => {
            const upper = { ...popcorn, id: "Zebra" };
            const merged = mergedOf(
                BASE,
                edited(BASE, addElement(upper)),
                edited(BASE, addElement(popcorn)),
            );
            expect(
                (merged?.domainStory.businessObjects as ElementRecord[]).map(
                    ({ id }) => id,
                ),
            ).toEqual([
                "Zebra",
                "annotation_link_1",
                "box_office",
                "buys",
                "cashier",
                "customer",
                "hands_over",
                "note",
                "popcorn",
                "ticket",
            ]);
        });
    });

    describe("group membership: a member's group is a field of the element", () => {
        it("conflicts on a member moved out of its group on one side and relabeled on the other", () => {
            expectConflict(
                edited(BASE, (story) => {
                    delete elementOf(story, "cashier")["parent"];
                }),
                edited(BASE, relabelCashier),
                ["cashier"],
            );
        });

        it("removes a group whose members the other side left alone; they stay at the background", () => {
            expectMerged(
                edited(BASE, removeBoxOffice),
                edited(BASE, relabelCustomer),
                edited(BASE, removeBoxOffice, relabelCustomer),
            );
        });

        it("conflicts on a group removed on one side and a member changed on the other, naming the member and the group", () => {
            expectConflict(
                edited(BASE, removeBoxOffice),
                edited(BASE, relabelCashier),
                ["box_office", "cashier"],
            );
        });

        it("conflicts on a group removed on one side and relabeled on the other", () => {
            expectConflict(
                edited(BASE, removeBoxOffice),
                edited(BASE, (story) => {
                    elementOf(story, "box_office").name = "Foyer";
                }),
                ["box_office"],
            );
        });

        it("conflicts on a member added to a group the other side removed, naming the member and the group", () => {
            expectConflict(
                edited(BASE, removeBoxOffice),
                edited(BASE, addElement({ ...popcorn, parent: "box_office" })),
                ["box_office", "popcorn"],
            );
        });

        it("conflicts on two groups that each side put into the other, naming both", () => {
            const lobby: ElementRecord = {
                id: "lobby",
                type: "domainStory:group",
                name: "Lobby",
                x: 0,
                y: 400,
                width: 300,
                height: 200,
            };
            const withLobby = edited(BASE, addElement(lobby));
            expect(
                conflictsOf(
                    withLobby,
                    edited(withLobby, (story) => {
                        elementOf(story, "lobby").parent = "box_office";
                    }),
                    edited(withLobby, (story) => {
                        elementOf(story, "box_office").parent = "lobby";
                    }),
                ),
            ).toEqual(["box_office", "lobby"]);
        });

        it("conflicts on a group cycle the two sides close through a group neither changed, naming every group on it", () => {
            const group = (id: string, parent?: string): ElementRecord => ({
                id,
                type: "domainStory:group",
                name: id,
                x: 0,
                y: 400,
                width: 300,
                height: 200,
                ...(parent === undefined ? {} : { parent }),
            });
            const withFoyer = edited(
                BASE,
                addElement(group("lobby")),
                addElement(group("foyer", "lobby")),
            );
            expect(
                conflictsOf(
                    withFoyer,
                    edited(withFoyer, (story) => {
                        elementOf(story, "lobby").parent = "box_office";
                    }),
                    edited(withFoyer, (story) => {
                        elementOf(story, "box_office").parent = "foyer";
                    }),
                ),
            ).toEqual(["box_office", "foyer", "lobby"]);
        });

        it("conflicts on a member changed on one side whose group the other side removed without moving it, naming the member and the group", () => {
            expectConflict(
                edited(BASE, removeElements("box_office")),
                edited(BASE, relabelCashier),
                ["box_office", "cashier"],
            );
        });

        it("keeps a member added to a group that conflicts, naming only the group", () => {
            expectConflict(
                edited(BASE, removeBoxOffice),
                edited(
                    BASE,
                    (story) => {
                        elementOf(story, "box_office").name = "Foyer";
                    },
                    addElement({ ...popcorn, parent: "box_office" }),
                ),
                ["box_office"],
            );
        });
    });

    // Each side's import accepts groups nesting up to 1,000 deep (ADR
    // EDT-9), and so must the import of what the merge writes.
    describe("group nesting: the merged groups nest at most 1,000 deep", () => {
        /** `g0` to `g499` nest 500 deep. */
        const withChain = edited(BASE, addGroupChain("g", 500));
        /** A group around the chain: `g499` lies at depth 501. */
        const wrapped = edited(
            withChain,
            addGroupChain("outer", 1),
            moveIntoGroup("g0", "outer0"),
        );

        it("reports a conflict when the merged groups nest 1,001 deep", () => {
            // 500 groups more in `g499`: 1,000 deep on this side alone.
            const deepened = edited(
                withChain,
                addGroupChain("inner", 500, "g499"),
            );

            expect(conflictsOf(withChain, deepened, wrapped)).toEqual([
                "inner499",
            ]);
            expect(conflictsOf(withChain, wrapped, deepened)).toEqual([
                "inner499",
            ]);
        });

        it("merges two sides whose groups stay within the limit", () => {
            const deepened = edited(
                withChain,
                addGroupChain("inner", 499, "g499"),
            );
            const expected = inIdOrder(
                edited(
                    withChain,
                    addGroupChain("inner", 499, "g499"),
                    addGroupChain("outer", 1),
                    moveIntoGroup("g0", "outer0"),
                ),
            );

            expect(mergedOf(withChain, deepened, wrapped)).toEqual(expected);
            expect(mergedOf(withChain, wrapped, deepened)).toEqual(expected);
        });

        it("names every group past the limit, also one that no side changed", () => {
            // On each side the chain nests 507 deep; merged, the two inserted
            // runs of 495 groups push `m8` and `m9` past the limit.
            const chained = edited(
                BASE,
                addGroupChain("a", 2),
                addGroupChain("m", 10, "a1"),
            );
            const raised = edited(
                chained,
                addGroupChain("p", 495),
                moveIntoGroup("a0", "p494"),
            );
            const spread = edited(
                chained,
                addGroupChain("q", 495, "a0"),
                moveIntoGroup("a1", "q494"),
            );

            expect(conflictsOf(chained, raised, spread)).toEqual(["m8", "m9"]);
            expect(conflictsOf(chained, spread, raised)).toEqual(["m8", "m9"]);
        });
    });

    describe("connections: rule 2, an end the other side removed", () => {
        it("conflicts on an activity added from an actor the other side removed, naming both", () => {
            expectConflict(
                edited(BASE, removeCustomer),
                edited(
                    BASE,
                    addElement(activity("pays", "customer", "ticket", 3)),
                ),
                ["customer", "pays"],
            );
        });

        it("conflicts on an activity relabeled while the other side removed its target, naming both", () => {
            expectConflict(
                edited(BASE, removeTicket),
                edited(BASE, (story) => {
                    elementOf(story, "buys").name = "orders";
                }),
                ["buys", "ticket"],
            );
        });

        it("conflicts on an annotation link added to an annotation the other side removed", () => {
            const link: ElementRecord = {
                ...activity("annotation_link_2", "customer", "note", null),
                type: "domainStory:connection",
                name: "",
            };
            delete link["number"];
            expectConflict(
                edited(BASE, removeElements("note", "annotation_link_1")),
                edited(BASE, addElement(link)),
                ["annotation_link_2", "note"],
            );
        });

        it("keeps an activity added between elements both sides kept", () => {
            const pays = activity("pays", "customer", "ticket", 3);
            expectMerged(
                edited(BASE, addElement(pays)),
                edited(BASE, removeElements("note", "annotation_link_1")),
                edited(
                    BASE,
                    addElement(pays),
                    removeElements("note", "annotation_link_1"),
                ),
            );
        });
    });

    describe("connections: rule 2, an end the merge resolves", () => {
        it("conflicts on a connection whose missing end the other side adds, naming both", () => {
            const pays = {
                ...activity("pays", "customer", "popcorn", 3),
                waypoints: [],
            };
            expectConflict(
                edited(BASE, addElement(popcorn)),
                edited(BASE, addElement(pays)),
                ["pays", "popcorn"],
            );
        });

        it("conflicts on a connection relabeled on one side whose missing end the other side adds, naming both", () => {
            const withPays = edited(
                BASE,
                addElement(activity("pays", "customer", "popcorn", 3)),
            );
            const merge = mergeStoryDocuments(
                withPays,
                edited(withPays, addElement(popcorn)),
                edited(withPays, (story) => {
                    elementOf(story, "pays").name = "orders";
                }),
            );
            expect(merge.conflictingIds).toEqual(["pays", "popcorn"]);
        });
    });

    describe("sequence numbers: rule 3, never renumbered", () => {
        it("keeps two activities both sides numbered 3 exactly as each side wrote them", () => {
            const pays = activity("pays", "customer", "ticket", 3);
            const checks = activity("checks", "cashier", "ticket", 3);
            const merged = mergedOf(
                BASE,
                edited(BASE, addElement(pays)),
                edited(BASE, addElement(checks)),
            );
            expect(merged).toEqual(
                inIdOrder(edited(BASE, addElement(pays), addElement(checks))),
            );
            const sequenceNumbers = (
                merged?.domainStory.businessObjects as ElementRecord[]
            )
                .filter((element) => element.type === "domainStory:activity")
                .map(({ id, number }) => [id, number]);
            expect(sequenceNumbers).toEqual([
                ["buys", 1],
                ["checks", 3],
                ["hands_over", 2],
                ["pays", 3],
            ]);
        });
    });

    describe("metadata: title, description and scope value by value", () => {
        it("keeps a new title from one side and a new description from the other", () => {
            expectMerged(
                edited(BASE, retitle("At the cinema")),
                edited(BASE, redescribe("Cash only")),
                edited(BASE, retitle("At the cinema"), redescribe("Cash only")),
            );
        });

        it("conflicts on two different titles", () => {
            expectConflict(
                edited(BASE, retitle("At the cinema")),
                edited(BASE, retitle("Box office")),
                ["/domainStory/title"],
            );
        });

        it("conflicts on two different descriptions", () => {
            expectConflict(
                edited(BASE, redescribe("Cash only")),
                edited(BASE, redescribe("Cards too")),
                ["/domainStory/description"],
            );
        });

        it("keeps a new granularity from one side and a new point in time from the other", () => {
            const fineGrained = (story: EditableStory) => {
                story.domainStory.scope!["granularity"] = "fine-grained";
            };
            const toBe = (story: EditableStory) => {
                story.domainStory.scope!["pointInTime"] = "to-be";
            };
            expectMerged(
                edited(BASE, fineGrained),
                edited(BASE, toBe),
                edited(BASE, fineGrained, toBe),
            );
        });

        it("conflicts on two different granularities", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story.domainStory.scope!["granularity"] = "fine-grained";
                }),
                edited(BASE, (story) => {
                    story.domainStory.scope!["granularity"] = "medium-grained";
                }),
                ["/domainStory/scope/granularity"],
            );
        });

        it("keeps a scope one side added to a story without one", () => {
            const unscoped = edited(BASE, (story) => {
                delete story.domainStory.scope;
            });
            const scoped = edited(unscoped, (story) => {
                story.domainStory.scope = { domainPurity: "pure" };
            });
            expect(
                mergedOf(unscoped, scoped, edited(unscoped, relabelCashier)),
            ).toEqual(inIdOrder(edited(scoped, relabelCashier)));
        });

        it("removes a scope one side removed and the other left alone", () => {
            const unscope = (story: EditableStory) => {
                delete story.domainStory.scope;
            };
            expectMerged(
                edited(BASE, unscope),
                edited(BASE, relabelCashier),
                edited(BASE, unscope, relabelCashier),
            );
        });

        it("conflicts on a scope removed on one side and given a new value on the other", () => {
            expectConflict(
                edited(BASE, (story) => {
                    delete story.domainStory.scope;
                }),
                edited(BASE, (story) => {
                    story.domainStory.scope!["domainPurity"] = "pure";
                }),
                ["/domainStory/scope"],
            );
        });

        describe("a scope that a story document states as null", () => {
            const nullScope = (story: EditableStory) => {
                story.domainStory.scope = null;
            };

            it("M1: keeps a null scope that no side changed", () => {
                const unscoped = edited(BASE, nullScope);
                expect(mergedOf(unscoped, unscoped, unscoped)).toEqual(
                    inIdOrder(unscoped),
                );
            });

            it("keeps a null scope one side set and the other left alone", () => {
                expectMerged(
                    edited(BASE, nullScope),
                    edited(BASE, relabelCashier),
                    edited(BASE, nullScope, relabelCashier),
                );
            });

            it("keeps a scope one side gave a story with a null scope", () => {
                const unscoped = edited(BASE, nullScope);
                const scoped = edited(unscoped, (story) => {
                    story.domainStory.scope = { domainPurity: "pure" };
                });
                expect(mergedOf(unscoped, unscoped, scoped)).toEqual(
                    inIdOrder(scoped),
                );
                expect(mergedOf(unscoped, scoped, unscoped)).toEqual(
                    inIdOrder(scoped),
                );
            });

            it("conflicts on a scope set to null on one side and removed on the other", () => {
                expectConflict(
                    edited(BASE, nullScope),
                    edited(BASE, (story) => {
                        delete story.domainStory.scope;
                    }),
                    ["/domainStory/scope"],
                );
            });

            it("conflicts on a scope set to null on one side and given a new value on the other", () => {
                expectConflict(
                    edited(BASE, nullScope),
                    edited(BASE, (story) => {
                        story.domainStory.scope!["domainPurity"] = "pure";
                    }),
                    ["/domainStory/scope"],
                );
            });
        });

        it("conflicts on two different versions", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story.domainStory.version = "4.1.0";
                }),
                edited(BASE, (story) => {
                    story.domainStory.version = "5.0.0";
                }),
                ["/domainStory/version"],
            );
        });
    });

    describe("the icon set: its name, icons by icon name, and the palette order", () => {
        const actorNames = (document: DomainStoryDocument | undefined) =>
            Object.keys(document?.iconSet.actors ?? {});

        it("keeps a new icon-set name from one side and an element change from the other", () => {
            const renameIconSet = (story: EditableStory) => {
                story.iconSet.name = "Multiplex";
            };
            expectMerged(
                edited(BASE, renameIconSet),
                edited(BASE, relabelCashier),
                edited(BASE, renameIconSet, relabelCashier),
            );
        });

        it("conflicts on two different icon-set names", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story.iconSet.name = "Multiplex";
                }),
                edited(BASE, (story) => {
                    story.iconSet.name = "Arthouse";
                }),
                ["/iconSet/name"],
            );
        });

        it("keeps an actor icon from one side and a work-object icon from the other", () => {
            const addCashierIcon = (story: EditableStory) => {
                story.iconSet.actors["Cashier"] = "<svg>cashier</svg>";
            };
            const addTicketIcon = (story: EditableStory) => {
                story.iconSet.workObjects["Ticket"] = TICKET;
            };
            expectMerged(
                edited(BASE, addCashierIcon),
                edited(BASE, addTicketIcon),
                edited(BASE, addCashierIcon, addTicketIcon),
            );
        });

        it("keeps new artwork from each side for different icons", () => {
            const newPerson = (story: EditableStory) => {
                story.iconSet.actors["Person"] = "<svg>person 2</svg>";
            };
            const newDocument = (story: EditableStory) => {
                story.iconSet.workObjects["Document"] = "<svg>document 2</svg>";
            };
            expectMerged(
                edited(BASE, newPerson),
                edited(BASE, newDocument),
                edited(BASE, newPerson, newDocument),
            );
        });

        it("conflicts on two different artworks for one icon, naming the icon", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story.iconSet.actors["Person"] = "<svg>person 2</svg>";
                }),
                edited(BASE, (story) => {
                    story.iconSet.actors["Person"] = "<svg>person 3</svg>";
                }),
                ["/iconSet/actors/Person"],
            );
        });

        it("conflicts on new artwork against the removal of the icon", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story.iconSet.actors["System"] = "<svg>system 2</svg>";
                }),
                edited(BASE, (story) => {
                    delete story.iconSet.actors["System"];
                }),
                ["/iconSet/actors/System"],
            );
        });

        it("keeps an icon of one name offered for actors and for work objects apart", () => {
            const asWorkObject = (story: EditableStory) => {
                story.iconSet.workObjects["System"] = "<svg>server</svg>";
            };
            const withoutActor = (story: EditableStory) => {
                delete story.iconSet.actors["System"];
            };
            expectMerged(
                edited(BASE, asWorkObject),
                edited(BASE, withoutActor),
                edited(BASE, asWorkObject, withoutActor),
            );
        });

        it("keeps one side's new palette order, with the other side's new icon after the icon it follows there", () => {
            const reorder = (story: EditableStory) => {
                story.iconSet.actors = { System: SYSTEM, Person: PERSON };
            };
            const addAfterPerson = (story: EditableStory) => {
                story.iconSet.actors = {
                    Person: PERSON,
                    Cashier: "<svg>cashier</svg>",
                    System: SYSTEM,
                };
            };
            expect(
                actorNames(
                    mergedOf(
                        BASE,
                        edited(BASE, reorder),
                        edited(BASE, addAfterPerson),
                    ),
                ),
            ).toEqual(["System", "Person", "Cashier"]);
            expect(
                actorNames(
                    mergedOf(
                        BASE,
                        edited(BASE, addAfterPerson),
                        edited(BASE, reorder),
                    ),
                ),
            ).toEqual(["System", "Person", "Cashier"]);
        });

        it("puts an icon appended on one side after the icon it follows there, not at the end of the other side's new order", () => {
            const reorder = (story: EditableStory) => {
                story.iconSet.actors = { System: SYSTEM, Person: PERSON };
            };
            const append = (story: EditableStory) => {
                story.iconSet.actors["Cashier"] = "<svg>cashier</svg>";
            };
            expect(
                actorNames(
                    mergedOf(BASE, edited(BASE, append), edited(BASE, reorder)),
                ),
            ).toEqual(["System", "Cashier", "Person"]);
        });

        it("puts a new icon that leads the other side's palette first", () => {
            const addFirst = (story: EditableStory) => {
                story.iconSet.actors = {
                    Cashier: "<svg>cashier</svg>",
                    Person: PERSON,
                    System: SYSTEM,
                };
            };
            const addLast = (story: EditableStory) => {
                story.iconSet.actors["Usher"] = "<svg>usher</svg>";
            };
            expect(
                actorNames(
                    mergedOf(
                        BASE,
                        edited(BASE, addFirst),
                        edited(BASE, addLast),
                    ),
                ),
            ).toEqual(["Cashier", "Person", "System", "Usher"]);
        });

        it("puts the outside's new icon right after the icon it follows, ahead of the draft's new icon there", () => {
            const addCashier = (story: EditableStory) => {
                story.iconSet.actors = {
                    Person: PERSON,
                    Cashier: "<svg>cashier</svg>",
                    System: SYSTEM,
                };
            };
            const addUsher = (story: EditableStory) => {
                story.iconSet.actors = {
                    Person: PERSON,
                    Usher: "<svg>usher</svg>",
                    System: SYSTEM,
                };
            };
            expect(
                actorNames(
                    mergedOf(
                        BASE,
                        edited(BASE, addCashier),
                        edited(BASE, addUsher),
                    ),
                ),
            ).toEqual(["Person", "Cashier", "Usher", "System"]);
        });

        it("keeps the other side's new palette order beside a side that only removed an icon", () => {
            const threeActors = edited(BASE, (story) => {
                story.iconSet.actors["Usher"] = "<svg>usher</svg>";
            });
            const usher = threeActors.iconSet.actors["Usher"]!;
            expect(
                actorNames(
                    mergedOf(
                        threeActors,
                        edited(threeActors, (story) => {
                            delete story.iconSet.actors["System"];
                        }),
                        edited(threeActors, (story) => {
                            story.iconSet.actors = {
                                Usher: usher,
                                Person: PERSON,
                                System: SYSTEM,
                            };
                        }),
                    ),
                ),
            ).toEqual(["Usher", "Person"]);
        });

        it("keeps a palette order both sides changed alike", () => {
            const reorder = (story: EditableStory) => {
                story.iconSet.actors = { System: SYSTEM, Person: PERSON };
            };
            expect(
                actorNames(
                    mergedOf(
                        BASE,
                        edited(BASE, reorder),
                        edited(BASE, reorder, relabelCashier),
                    ),
                ),
            ).toEqual(["System", "Person"]);
        });

        it("conflicts on two different palette orders, naming the dictionary", () => {
            const threeActors = edited(BASE, (story) => {
                story.iconSet.actors["Usher"] = "<svg>usher</svg>";
            });
            const usher = threeActors.iconSet.actors["Usher"]!;
            expect(
                conflictsOf(
                    threeActors,
                    edited(threeActors, (story) => {
                        story.iconSet.actors = {
                            System: SYSTEM,
                            Person: PERSON,
                            Usher: usher,
                        };
                    }),
                    edited(threeActors, (story) => {
                        story.iconSet.actors = {
                            Person: PERSON,
                            Usher: usher,
                            System: SYSTEM,
                        };
                    }),
                ),
            ).toEqual(["/iconSet/actors"]);
        });

        it("names only the dictionary when its palette orders conflict, not an element drawn with an icon one side added", () => {
            const threeActors = edited(BASE, (story) => {
                story.iconSet.actors["Usher"] = "<svg>usher</svg>";
            });
            const usher = threeActors.iconSet.actors["Usher"]!;
            const clerk: ElementRecord = {
                id: "clerk",
                type: "domainStory:actorCashier",
                name: "Clerk",
                x: 700,
                y: 100,
                width: 75,
                height: 75,
            };
            const reordered = edited(threeActors, (story) => {
                story.iconSet.actors = {
                    System: SYSTEM,
                    Person: PERSON,
                    Usher: usher,
                };
            });
            const otherwiseReorderedWithClerk = edited(
                threeActors,
                (story) => {
                    story.iconSet.actors = {
                        Person: PERSON,
                        Usher: usher,
                        System: SYSTEM,
                        Cashier: "<svg>cashier</svg>",
                    };
                },
                addElement(clerk),
            );
            expect(
                conflictsOf(
                    threeActors,
                    reordered,
                    otherwiseReorderedWithClerk,
                ),
            ).toEqual(["/iconSet/actors"]);
            expect(
                conflictsOf(
                    threeActors,
                    otherwiseReorderedWithClerk,
                    reordered,
                ),
            ).toEqual(["/iconSet/actors"]);
        });

        const systemActor: ElementRecord = {
            id: "till",
            type: "domainStory:actorSystem",
            name: "Till",
            x: 700,
            y: 100,
            width: 75,
            height: 75,
        };
        const removeSystemIcon = (story: EditableStory) => {
            delete story.iconSet.actors["System"];
        };

        it("conflicts on an icon one side removed while the other side drew an element with it", () => {
            expectConflict(
                edited(BASE, removeSystemIcon),
                edited(BASE, addElement(systemActor)),
                ["/iconSet/actors/System", "till"],
            );
        });

        it("names every element drawn with an icon one side removed", () => {
            const zebra: ElementRecord = {
                ...systemActor,
                id: "zebra",
                name: "Zebra",
                y: 300,
            };
            expectConflict(
                edited(BASE, removeSystemIcon),
                edited(BASE, addElement(systemActor), addElement(zebra)),
                ["/iconSet/actors/System", "till", "zebra"],
            );
        });

        it("names a new element drawn with an icon whose artwork one side changed and the other removed", () => {
            expectConflict(
                edited(
                    BASE,
                    (story) => {
                        story.iconSet.actors["System"] = "<svg>system 2</svg>";
                    },
                    addElement(systemActor),
                ),
                edited(BASE, removeSystemIcon),
                ["/iconSet/actors/System", "till"],
            );
        });

        it("conflicts on a work-object icon one side removed while the other side drew an element with it", () => {
            expectConflict(
                edited(BASE, (story) => {
                    delete story.iconSet.workObjects["Document"];
                }),
                edited(BASE, addElement(popcorn)),
                ["/iconSet/workObjects/Document", "popcorn"],
            );
        });

        it("keeps an icon one side added together with an element drawn with it", () => {
            const addCashier = (story: EditableStory) => {
                story.iconSet.actors["Cashier"] = "<svg>cashier</svg>";
            };
            const clerk: ElementRecord = {
                ...systemActor,
                id: "clerk",
                type: "domainStory:actorCashier",
                name: "Clerk",
            };
            expectMerged(
                edited(BASE, addCashier, addElement(clerk)),
                edited(BASE, relabelCustomer),
                edited(BASE, addCashier, addElement(clerk), relabelCustomer),
            );
        });

        describe("an element the removing side kept as it was", () => {
            const withTill = edited(BASE, addElement(systemActor));
            const withoutSystemIcon = edited(withTill, removeSystemIcon);

            it("M1: takes an outside text whose icon set lacks the icon of an element it kept", () => {
                expect(mergedOf(withTill, withoutSystemIcon, withTill)).toEqual(
                    inIdOrder(withoutSystemIcon),
                );
            });

            it("M1: keeps a draft whose icon set lacks the icon of an element it kept", () => {
                expect(mergedOf(withTill, withTill, withoutSystemIcon)).toEqual(
                    inIdOrder(withoutSystemIcon),
                );
            });

            it("keeps it without the icon beside the other side's change elsewhere", () => {
                expect(
                    mergedOf(
                        withTill,
                        withoutSystemIcon,
                        edited(withTill, relabelCashier),
                    ),
                ).toEqual(inIdOrder(edited(withoutSystemIcon, relabelCashier)));
            });

            it("conflicts on a move of it on the other side, naming the icon and the element", () => {
                const moveTill = (story: EditableStory) => {
                    elementOf(story, "till").x = 820;
                };
                expect(
                    conflictsOf(
                        withTill,
                        withoutSystemIcon,
                        edited(withTill, moveTill),
                    ),
                ).toEqual(["/iconSet/actors/System", "till"]);
            });
        });

        describe("an icon set without icons, which the export writes without a name", () => {
            const unnamed = edited(BASE, (story) => {
                story.iconSet.name = "";
            });
            const withoutIcons = edited(unnamed, (story) => {
                story.iconSet.actors = {};
                story.iconSet.workObjects = {};
            });

            it("M1: takes an outside text that removed every icon", () => {
                expect(mergedOf(unnamed, withoutIcons, unnamed)).toEqual(
                    inIdOrder(withoutIcons),
                );
            });

            it("conflicts on a new icon-set name against the removal of every icon", () => {
                const renamed = edited(unnamed, (story) => {
                    story.iconSet.name = "Multiplex";
                });
                expect(conflictsOf(unnamed, withoutIcons, renamed)).toEqual([
                    "/iconSet/name",
                ]);
                expect(conflictsOf(unnamed, renamed, withoutIcons)).toEqual([
                    "/iconSet/name",
                ]);
            });
        });

        it("keeps the name of an icon set that still offers actor icons but no work-object icon", () => {
            const removeDocumentIcon = (story: EditableStory) => {
                delete story.iconSet.workObjects["Document"];
            };
            expectMerged(
                edited(BASE, removeDocumentIcon),
                edited(BASE, relabelCashier),
                edited(BASE, removeDocumentIcon, relabelCashier),
            );
        });

        it("draws an activity with no icon, even beside an icon without a name that one side removed", () => {
            const withBlankIcon = edited(BASE, (story) => {
                story.iconSet.workObjects[""] = "<svg>blank</svg>";
            });
            const removeBlankIcon = (story: EditableStory) => {
                delete story.iconSet.workObjects[""];
            };
            const pays = addElement(activity("pays", "customer", "ticket", 3));
            expect(
                mergedOf(
                    withBlankIcon,
                    edited(withBlankIcon, removeBlankIcon),
                    edited(withBlankIcon, pays),
                ),
            ).toEqual(inIdOrder(edited(withBlankIcon, removeBlankIcon, pays)));
        });

        it("leaves an element alone whose icon no side's icon set had", () => {
            const unknownIcon: ElementRecord = {
                ...popcorn,
                type: "domainStory:workObjectBucket",
            };
            expectMerged(
                edited(BASE, addElement(unknownIcon)),
                edited(BASE, relabelCashier),
                edited(BASE, addElement(unknownIcon), relabelCashier),
            );
        });
    });

    describe("unknown fields (ADR DOC-4): by key on every level", () => {
        it.each([
            [
                "the envelope",
                (story: EditableStory, value: unknown) => {
                    story["origin"] = value;
                },
                "/origin",
            ],
            [
                "the domain story",
                (story: EditableStory, value: unknown) => {
                    story.domainStory["origin"] = value;
                },
                "/domainStory/origin",
            ],
            [
                "the scope",
                (story: EditableStory, value: unknown) => {
                    story.domainStory.scope!["origin"] = value;
                },
                "/domainStory/scope/origin",
            ],
            [
                "the icon set",
                (story: EditableStory, value: unknown) => {
                    story.iconSet["origin"] = value;
                },
                "/iconSet/origin",
            ],
        ])("on %s, keeps a new one from each side", (_level, setField) => {
            const expected = edited(
                BASE,
                (story) => setField(story, { tool: "a" }),
                relabelCashier,
            );
            expectMerged(
                edited(BASE, (story) => setField(story, { tool: "a" })),
                edited(BASE, relabelCashier),
                expected,
            );
        });

        it.each([
            [
                "the envelope",
                (story: EditableStory, value: unknown) => {
                    story["origin"] = value;
                },
                "/origin",
            ],
            [
                "the domain story",
                (story: EditableStory, value: unknown) => {
                    story.domainStory["origin"] = value;
                },
                "/domainStory/origin",
            ],
            [
                "the scope",
                (story: EditableStory, value: unknown) => {
                    story.domainStory.scope!["origin"] = value;
                },
                "/domainStory/scope/origin",
            ],
            [
                "the icon set",
                (story: EditableStory, value: unknown) => {
                    story.iconSet["origin"] = value;
                },
                "/iconSet/origin",
            ],
        ])(
            "on %s, conflicts on two different values, naming the field",
            (_level, setField, path) => {
                expectConflict(
                    edited(BASE, (story) => setField(story, { tool: "a" })),
                    edited(BASE, (story) => setField(story, { tool: "b" })),
                    [path],
                );
            },
        );

        it("conflicts on a null value against an object value", () => {
            expectConflict(
                edited(BASE, (story) => {
                    story["origin"] = null;
                }),
                edited(BASE, (story) => {
                    story["origin"] = { tool: "a" };
                }),
                ["/origin"],
            );
        });

        it("agrees on one value both sides wrote with its keys in another order", () => {
            const first = (story: EditableStory) => {
                story["origin"] = { tool: "a", version: 2 };
            };
            const second = (story: EditableStory) => {
                story["origin"] = { version: 2, tool: "a" };
            };
            expect(
                mergedOf(BASE, edited(BASE, first), edited(BASE, second)),
            ).toEqual(inIdOrder(edited(BASE, first)));
        });

        it.each([
            ["a list that lost its last item", ["a", "b"], ["a"]],
            ["a list where a record with its indexes stood", { 0: "a" }, ["a"]],
            ["a record where null stood", null, { tool: "a" }],
        ])(
            "takes from the outside %s",
            (_change, baseValue: unknown, externalValue: unknown) => {
                const withOrigin =
                    (value: unknown) => (story: EditableStory) => {
                        story["origin"] = value;
                    };
                const base = edited(BASE, withOrigin(baseValue));
                const external = edited(BASE, withOrigin(externalValue));
                expect(mergedOf(base, external, base)).toEqual(
                    inIdOrder(external),
                );
            },
        );

        it("keeps a field named like an Object.prototype member as an own field", () => {
            const withProtoField = edited(BASE, (story) => {
                Object.defineProperty(story, "__proto__", {
                    value: { tool: "a" },
                    enumerable: true,
                    writable: true,
                    configurable: true,
                });
            });
            const merged = mergedOf(
                BASE,
                withProtoField,
                edited(BASE, relabelCashier),
            );
            expect(Object.keys(merged ?? {})).toContain("__proto__");
            expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
            expect(
                Object.getOwnPropertyDescriptor(merged, "__proto__")?.value,
            ).toEqual({ tool: "a" });
        });
    });

    describe("what a conflict names: each conflict under a name of its own", () => {
        const withField =
            (name: string, value: unknown) => (story: EditableStory) => {
                Object.defineProperty(story, name, {
                    value,
                    enumerable: true,
                    writable: true,
                    configurable: true,
                });
            };

        it("names an unknown field whose key holds a dot apart from the nested field the key spells", () => {
            expectConflict(
                edited(
                    BASE,
                    withField("domainStory.title", "a"),
                    retitle("At the cinema"),
                ),
                edited(
                    BASE,
                    withField("domainStory.title", "b"),
                    retitle("At the box office"),
                ),
                ["/domainStory.title", "/domainStory/title"],
            );
        });

        it("names an unknown field whose key spells a nested field by its own key alone", () => {
            expectConflict(
                edited(BASE, withField("iconSet.name", "a")),
                edited(BASE, withField("iconSet.name", "b")),
                ["/iconSet.name"],
            );
        });

        it("names an unknown icon-set field whose key holds a dot apart from the icon the key spells", () => {
            const setBoth = (value: string) => (story: EditableStory) => {
                story.iconSet["actors.Person"] = value;
                story.iconSet.actors["Person"] = `<svg>${value}</svg>`;
            };
            expectConflict(
                edited(BASE, setBoth("a")),
                edited(BASE, setBoth("b")),
                ["/iconSet/actors.Person", "/iconSet/actors/Person"],
            );
        });

        it("writes a slash in a key as ~1 and a tilde as ~0, so keys that differ there stay apart", () => {
            expectConflict(
                edited(
                    BASE,
                    withField("a/b", "x"),
                    withField("a~1b", "x"),
                    withField("~", "x"),
                ),
                edited(
                    BASE,
                    withField("a/b", "y"),
                    withField("a~1b", "y"),
                    withField("~", "y"),
                ),
                ["/a~01b", "/a~1b", "/~0"],
            );
        });

        it("names the icon an element lost by its icon name as one segment", () => {
            const deskIcon = (story: EditableStory) => {
                story.iconSet.actors["Cash.desk/2"] = "<svg>desk</svg>";
            };
            const base = edited(BASE, deskIcon);
            const desk: ElementRecord = {
                id: "desk",
                type: "domainStory:actorCash.desk/2",
                name: "Desk",
                x: 700,
                y: 100,
                width: 75,
                height: 75,
            };
            const removeDeskIcon = (story: EditableStory) => {
                delete story.iconSet.actors["Cash.desk/2"];
            };
            const expected = ["/iconSet/actors/Cash.desk~12", "desk"];
            expect(
                conflictsOf(
                    base,
                    edited(base, removeDeskIcon),
                    edited(base, addElement(desk)),
                ),
            ).toEqual(expected);
            expect(
                conflictsOf(
                    base,
                    edited(base, addElement(desk)),
                    edited(base, removeDeskIcon),
                ),
            ).toEqual(expected);
        });

        it("names an element by its id, apart from every field", () => {
            const fieldLike = (name: string) => (story: EditableStory) => {
                story.iconSet.name = name;
                addElement({ ...popcorn, id: "/iconSet/name", name })(story);
            };
            expectConflict(
                edited(BASE, fieldLike("Multiplex")),
                edited(BASE, fieldLike("Arthouse")),
                ["/iconSet/name", "~/iconSet/name"],
            );
        });

        it("puts a tilde before an element id that begins with one, so it stays apart from the id without it", () => {
            const relabel = (name: string) => (story: EditableStory) => {
                addElement({ ...popcorn, id: "~popcorn", name })(story);
                addElement({ ...popcorn, id: "~~popcorn", name })(story);
                addElement({ ...popcorn, name })(story);
            };
            expectConflict(
                edited(BASE, relabel("Nachos")),
                edited(BASE, relabel("Pretzel")),
                ["popcorn", "~~popcorn", "~~~popcorn"],
            );
        });
    });

    describe("the merged document", () => {
        it("is a plain document whose fields the caller may change and remove", () => {
            const merged = mergedOf(
                BASE,
                edited(BASE, retitle("At the cinema")),
                edited(BASE, relabelCashier),
            ) as unknown as EditableStory;

            merged.domainStory.title = "At the multiplex";
            delete (merged.iconSet as Partial<EditableStory["iconSet"]>).name;

            expect(merged.domainStory.title).toBe("At the multiplex");
            expect(Object.keys(merged.iconSet)).toEqual([
                "actors",
                "workObjects",
            ]);
        });
    });

    describe("M5: determinism", () => {
        it("gives the same document for the same three documents", () => {
            const external = edited(BASE, moveCustomer, addElement(popcorn));
            const draft = edited(
                BASE,
                relabelCashier,
                retitle("At the cinema"),
            );
            expect(mergedOf(BASE, external, draft)).toEqual(
                mergedOf(BASE, external, draft),
            );
        });

        it("gives the same document whatever order the sides list their elements in", () => {
            const external = edited(BASE, moveCustomer);
            const reversedDraft = edited(BASE, relabelCashier, (story) => {
                story.domainStory.businessObjects.reverse();
            });
            expect(mergedOf(BASE, external, reversedDraft)).toEqual(
                mergedOf(BASE, external, edited(BASE, relabelCashier)),
            );
        });

        it("changes none of the three documents", () => {
            const external = deepFreeze(edited(BASE, moveCustomer));
            const draft = deepFreeze(edited(BASE, relabelCashier));
            const base = deepFreeze(structuredClone(BASE));
            expect(mergedOf(base, external, draft)).toEqual(
                inIdOrder(edited(BASE, moveCustomer, relabelCashier)),
            );
        });
    });
});
