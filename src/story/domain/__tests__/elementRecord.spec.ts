import { describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import { isConnectionRecord } from "../elementRecord";

describe("isConnectionRecord", () => {
    const [actor, workObject, activity, group, annotation, annotationLink] =
        aStory()
            .actor("actor")
            .workObject("work_object")
            .activity("actor", "work_object")
            .group(["actor"])
            .annotation("annotation", { annotates: "actor" })
            .build();

    it.each([
        ["an activity", activity],
        ["an annotation link", annotationLink],
    ])("takes %s for a connection", (_, record) => {
        expect(isConnectionRecord(record)).toBe(true);
    });

    it.each([
        ["an actor", actor],
        ["a work object", workObject],
        ["a group", group],
        ["an annotation", annotation],
    ])("does not take %s for a connection", (_, record) => {
        expect(isConnectionRecord(record)).toBe(false);
    });
});
