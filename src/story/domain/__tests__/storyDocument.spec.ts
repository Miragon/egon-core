import { describe, expect, it } from "vitest";
import {
    createStoryDocument,
    type StoryDocumentContent,
} from "../storyDocument";
import { NO_UNKNOWN_FIELDS } from "../unknownFields";
import { DomainPurity, Granularity_Grain, PointInTime } from "../scope";
import type { BusinessObject } from "../businessObject";

const actor = {
    id: "shape_1",
    type: "domainStory:actorPerson",
    name: "Alice",
    x: 10,
    y: 20,
} as unknown as BusinessObject;

const content: StoryDocumentContent = {
    iconSet: {
        name: "set",
        actors: { Person: "<svg/>" },
        workObjects: {},
    },
    businessObjects: [actor],
    title: "Buying a ticket",
    description: "At the cinema",
    scope: {
        granularity: Granularity_Grain.COARSE,
        pointInTime: PointInTime.AS_IS,
        domainPurity: DomainPurity.PURE,
    },
};

describe("createStoryDocument", () => {
    it("writes the v4.0.0 envelope, with the story's metadata on domainStory", () => {
        expect(createStoryDocument(content, NO_UNKNOWN_FIELDS)).toEqual({
            iconSet: {
                name: "set",
                actors: { Person: "<svg/>" },
                workObjects: {},
            },
            domainStory: {
                businessObjects: [
                    {
                        id: "shape_1",
                        type: "domainStory:actorPerson",
                        name: "Alice",
                        x: 10,
                        y: 20,
                    },
                ],
                title: "Buying a ticket",
                description: "At the cinema",
                version: "4.0.0",
                scope: {
                    granularity: "coarse-grained",
                    pointInTime: "as-is",
                    domainPurity: "pure",
                },
            },
        });
    });

    it("writes no scope for a story that has none", () => {
        const file = createStoryDocument(
            { ...content, scope: undefined },
            NO_UNKNOWN_FIELDS,
        );

        expect(Object.keys(file.domainStory)).toEqual([
            "businessObjects",
            "title",
            "description",
            "version",
        ]);
    });

    it("writes the unknown envelope fields after iconSet and domainStory", () => {
        const file = createStoryDocument(content, {
            ...NO_UNKNOWN_FIELDS,
            envelope: { "x-vendor-envelope": "kept", revision: 7 },
        });

        expect(Object.keys(file)).toEqual([
            "iconSet",
            "domainStory",
            "x-vendor-envelope",
            "revision",
        ]);
        expect(file).toMatchObject({
            "x-vendor-envelope": "kept",
            revision: 7,
        });
    });

    it("writes the unknown domainStory fields after its known fields", () => {
        const file = createStoryDocument(content, {
            ...NO_UNKNOWN_FIELDS,
            domainStory: { author: { name: "Ada" } },
        });

        expect(Object.keys(file.domainStory)).toEqual([
            "businessObjects",
            "title",
            "description",
            "version",
            "scope",
            "author",
        ]);
        expect(file.domainStory).toMatchObject({ author: { name: "Ada" } });
    });

    it("writes the unknown scope fields after its known fields", () => {
        const file = createStoryDocument(content, {
            ...NO_UNKNOWN_FIELDS,
            scope: { audience: "board" },
        });

        expect(file.domainStory.scope).toEqual({
            granularity: "coarse-grained",
            pointInTime: "as-is",
            domainPurity: "pure",
            audience: "board",
        });
        expect(Object.keys(file.domainStory.scope!)).toEqual([
            "granularity",
            "pointInTime",
            "domainPurity",
            "audience",
        ]);
    });

    it("writes the unknown iconSet fields after its known fields", () => {
        const file = createStoryDocument(content, {
            ...NO_UNKNOWN_FIELDS,
            iconSet: { license: "CC-BY" },
        });

        expect(file.iconSet).toEqual({
            name: "set",
            actors: { Person: "<svg/>" },
            workObjects: {},
            license: "CC-BY",
        });
    });

    it("never lets an unknown field overwrite the version an export writes", () => {
        const file = createStoryDocument(content, {
            ...NO_UNKNOWN_FIELDS,
            domainStory: { version: "9.9.9" },
            envelope: { domainStory: "replaced" },
        });

        expect(file.domainStory.version).toBe("4.0.0");
    });

    it("writes an element's unknown fields and none of its runtime or stripped keys", () => {
        const live = {
            ...actor,
            "x-vendor-element": "kept",
            children: ["shape_2"],
            di: {},
            incoming: [],
        } as unknown as BusinessObject;

        const file = createStoryDocument(
            { ...content, businessObjects: [live] },
            NO_UNKNOWN_FIELDS,
        );

        expect(file.domainStory.businessObjects).toEqual([
            {
                id: "shape_1",
                type: "domainStory:actorPerson",
                name: "Alice",
                x: 10,
                y: 20,
                "x-vendor-element": "kept",
            },
        ]);
    });

    it("keeps the order of the elements it is given", () => {
        const second = { ...actor, id: "shape_0" } as BusinessObject;

        const file = createStoryDocument(
            { ...content, businessObjects: [actor, second] },
            NO_UNKNOWN_FIELDS,
        );

        expect(
            file.domainStory.businessObjects.map(
                (element) => (element as { id: string }).id,
            ),
        ).toEqual(["shape_1", "shape_0"]);
    });
});
