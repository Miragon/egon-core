import { describe, expect, it } from "vitest";

import { interactionFor } from "../interactionPolicy";

const ON_THE_CANVAS = { id: "element_1" };

describe("interactionFor", () => {
    it.each([
        "domainStory:activity",
        // The import accepts a suffix on every element type.
        "domainStory:activitySuffix",
    ])("opens the activity popup for an activity of type %s", (type) => {
        expect(interactionFor(ON_THE_CANVAS, { type })).toBe("activityPopup");
    });

    it.each([
        "domainStory:actorPerson",
        "domainStory:workObjectDocument",
        "domainStory:textAnnotation",
        "domainStory:group",
    ])("opens the label editor for an element of type %s", (type) => {
        expect(interactionFor(ON_THE_CANVAS, { type })).toBe("labelEditor");
    });

    it.each([
        "domainStory:connection",
        "domainStory:unsupported",
        "bpmn:task",
        undefined,
    ])("opens nothing for an element of type %s", (type) => {
        expect(interactionFor(ON_THE_CANVAS, { type })).toBe("none");
    });

    it.each([null, undefined])(
        "opens nothing without an element record (%s)",
        (semanticObject) => {
            expect(interactionFor(ON_THE_CANVAS, semanticObject)).toBe("none");
        },
    );

    it.each(["domainStory:actorPerson", "domainStory:activity"])(
        "opens nothing on the canvas background, whatever type %s it carries",
        (type) => {
            expect(interactionFor({ id: "__implicitroot_1" }, { type })).toBe(
                "none",
            );
        },
    );
});
