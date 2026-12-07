import { describe, expect, it } from "vitest";

import {
    isListedElement,
    listedElements,
    reportsSelectionChange,
    selectedElementIds,
} from "../listedElement";

describe("which elements a story lists", () => {
    it.each([
        ["an actor", "domainStory:actorPerson"],
        ["a work object", "domainStory:workObjectDocument"],
        ["an activity", "domainStory:activity"],
        ["an annotation", "domainStory:textAnnotation"],
        ["an annotation link", "domainStory:connection"],
        ["a group", "domainStory:group"],
    ])("lists %s", (_case, type) => {
        expect(listedElements([{ id: "element_1", type }])).toStrictEqual([
            { id: "element_1" },
        ]);
        expect(isListedElement({ id: "element_1", type })).toBe(true);
    });

    it.each([
        ["the implicit root", { id: "__implicitroot_7f2a", type: "root" }],
        ["an element without a type", { id: "element_1" }],
        ["an unknown story type", { id: "element_1", type: "domainStory:" }],
        ["another notation's element", { id: "Task_1", type: "bpmn:Task" }],
    ])("does not list %s", (_case, snapshot) => {
        expect(listedElements([snapshot])).toStrictEqual([]);
        expect(isListedElement(snapshot)).toBe(false);
    });

    it("keeps the order it is given and drops what it does not list", () => {
        expect(
            listedElements([
                { id: "group_1", type: "domainStory:group" },
                { id: "__implicitroot_7f2a" },
                { id: "actor_1", type: "domainStory:actorPerson" },
                { id: "activity_1", type: "domainStory:activity" },
            ]),
        ).toStrictEqual([
            { id: "group_1" },
            { id: "actor_1" },
            { id: "activity_1" },
        ]);
    });

    it("lists an element given twice once, where it was first given", () => {
        expect(
            listedElements([
                {
                    id: "actor_1",
                    type: "domainStory:actorPerson",
                    name: "Clerk",
                },
                { id: "group_1", type: "domainStory:group" },
                {
                    id: "actor_1",
                    type: "domainStory:actorPerson",
                    name: "Other",
                },
            ]),
        ).toStrictEqual([{ id: "actor_1", label: "Clerk" }, { id: "group_1" }]);
    });

    it("lists nothing for an empty story", () => {
        expect(listedElements([])).toStrictEqual([]);
    });
});

describe("the label or text a listed element reports", () => {
    it.each([
        ["an actor", "domainStory:actorPerson", "Clerk"],
        ["a work object", "domainStory:workObjectDocument", "Invoice"],
        ["an activity", "domainStory:activity", "checks"],
        ["a group", "domainStory:group", "Back office"],
    ])("reports the label of %s", (_case, type, name) => {
        expect(
            listedElements([
                { id: "element_1", type, name, text: "not the label" },
            ]),
        ).toStrictEqual([{ id: "element_1", label: name }]);
    });

    it("reports the text of an annotation", () => {
        expect(
            listedElements([
                {
                    id: "annotation_1",
                    type: "domainStory:textAnnotation",
                    name: "not the text",
                    text: "Only on weekdays",
                },
            ]),
        ).toStrictEqual([{ id: "annotation_1", text: "Only on weekdays" }]);
    });

    it("reports neither label nor text for an annotation link, which has none", () => {
        expect(
            listedElements([
                {
                    id: "link_1",
                    type: "domainStory:connection",
                    name: "stray",
                    text: "stray",
                },
            ]),
        ).toStrictEqual([{ id: "link_1" }]);
    });

    it.each([
        ["empty", ""],
        ["missing", undefined],
        ["not text", 42],
        ["null", null],
    ])("reports no label when it is %s", (_case, name) => {
        expect(
            listedElements([
                { id: "actor_1", type: "domainStory:actorPerson", name },
            ]),
        ).toStrictEqual([{ id: "actor_1" }]);
    });

    it.each([
        ["empty", ""],
        ["not text", 42],
    ])("reports no text when an annotation's text is %s", (_case, text) => {
        expect(
            listedElements([
                {
                    id: "annotation_1",
                    type: "domainStory:textAnnotation",
                    text,
                },
            ]),
        ).toStrictEqual([{ id: "annotation_1" }]);
    });

    it("reports a one-character label", () => {
        expect(
            listedElements([
                { id: "actor_1", type: "domainStory:actorPerson", name: "A" },
            ]),
        ).toStrictEqual([{ id: "actor_1", label: "A" }]);
    });
});

describe("the selection a story reports", () => {
    it("keeps listed elements in the order they were selected", () => {
        expect(
            selectedElementIds([
                { id: "workObject_2", type: "domainStory:workObjectDocument" },
                { id: "actor_1", type: "domainStory:actorPerson" },
                { id: "activity_3", type: "domainStory:activity" },
            ]),
        ).toStrictEqual(["workObject_2", "actor_1", "activity_3"]);
    });

    it("drops what it does not list", () => {
        expect(
            selectedElementIds([
                { id: "__implicitroot_7f2a" },
                { id: "actor_1", type: "domainStory:actorPerson" },
                { id: "label_1", type: "label" },
            ]),
        ).toStrictEqual(["actor_1"]);
    });

    it("reports an element selected twice once, where it was first selected", () => {
        expect(
            selectedElementIds([
                { id: "actor_1", type: "domainStory:actorPerson" },
                { id: "group_1", type: "domainStory:group" },
                { id: "actor_1", type: "domainStory:actorPerson" },
            ]),
        ).toStrictEqual(["actor_1", "group_1"]);
    });

    it("reports an empty selection", () => {
        expect(selectedElementIds([])).toStrictEqual([]);
    });
});

describe("whether a change of the selection is reported", () => {
    it.each([
        ["from nothing to an element", [], ["actor_1"], true],
        ["from an element to nothing", ["actor_1"], [], true],
        ["from one element to another", ["actor_1"], ["group_1"], true],
        [
            "for the same element selected again, as a reveal does",
            ["actor_1"],
            ["actor_1"],
            true,
        ],
        ["from nothing to nothing", [], [], false],
    ])("%s", (_case, previous, next, reported) => {
        expect(reportsSelectionChange(previous, next)).toBe(reported);
    });
});
