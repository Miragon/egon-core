import { describe, expect, it } from "vitest";

import { ElementType } from "../elementTypes";
import {
    canAutocompleteLabel,
    labelSizesElement,
    semanticLabelField,
} from "../labelPolicy";

describe("semanticLabelField", () => {
    it.each([
        ElementType.ACTOR,
        ElementType.ACTOR + "Person",
        ElementType.WORK_OBJECT,
        ElementType.WORK_OBJECT + "Document",
        ElementType.ACTIVITY,
        ElementType.GROUP,
    ])("uses name for %s", (type) => {
        expect(semanticLabelField({ type })).toBe("name");
    });

    it("uses text for annotations", () => {
        expect(semanticLabelField({ type: ElementType.ANNOTATION })).toBe(
            "text",
        );
    });

    it.each([
        ElementType.ANNOTATION_LINK,
        "domainStory:unsupported",
        "bpmn:task",
        undefined,
    ])("returns undefined for unsupported or missing type %s", (type) => {
        expect(semanticLabelField({ type })).toBeUndefined();
    });

    it.each([null, undefined])("returns undefined for %s", (semantic) => {
        expect(semanticLabelField(semantic)).toBeUndefined();
    });
});

describe("canAutocompleteLabel", () => {
    it("accepts work-object types, including icon suffixes", () => {
        expect(
            canAutocompleteLabel({
                type: ElementType.WORK_OBJECT + "Document",
            }),
        ).toBe(true);
    });

    it.each([
        ElementType.ACTOR + "Person",
        ElementType.ACTIVITY,
        ElementType.GROUP,
        ElementType.ANNOTATION,
        ElementType.ANNOTATION_LINK,
        undefined,
    ])("rejects non-work-object or missing type %s", (type) => {
        expect(canAutocompleteLabel({ type })).toBe(false);
    });

    it.each([null, undefined])("rejects %s", (semantic) => {
        expect(canAutocompleteLabel(semantic)).toBe(false);
    });
});

describe("labelSizesElement", () => {
    it.each(["domainStory:textAnnotation", "domainStory:textAnnotationNote"])(
        "an annotation's text sets its size (%s)",
        (type) => {
            expect(labelSizesElement({ type })).toBe(true);
        },
    );

    it.each([
        "domainStory:actorPerson",
        "domainStory:workObjectDocument",
        "domainStory:activity",
        "domainStory:connection",
        "domainStory:group",
        undefined,
    ])("a label sits beside an element of type %s", (type) => {
        expect(labelSizesElement({ type })).toBe(false);
    });

    it.each([null, undefined])(
        "no element is sized by a label of %s",
        (semantic) => {
            expect(labelSizesElement(semantic)).toBe(false);
        },
    );
});
