import { describe, expect, it } from "vitest";

import type { IconSetExportConfiguration } from "../../../story/domain/iconSet";
import {
    EMPTY_STORY_ICON_SET,
    sameStoryIconSet,
    storyIconSetForExport,
} from "../storyIconSet";

const HOST_ICONS: IconSetExportConfiguration = {
    name: "host icons",
    actors: { Person: "<person/>", Robot: "<robot/>" },
    workObjects: { Document: "<document/>" },
};

describe("the icon set a story document carries", () => {
    it("is the same when name, icons, artwork and order are the same", () => {
        expect(
            sameStoryIconSet(HOST_ICONS, {
                name: "host icons",
                actors: { Person: "<person/>", Robot: "<robot/>" },
                workObjects: { Document: "<document/>" },
            }),
        ).toBe(true);
    });

    it("differs when an icon is renamed but keeps its artwork", () => {
        expect(
            sameStoryIconSet(HOST_ICONS, {
                ...HOST_ICONS,
                actors: { Pupil: "<person/>", Robot: "<robot/>" },
            }),
        ).toBe(false);
    });

    it("differs when the name differs", () => {
        expect(
            sameStoryIconSet(HOST_ICONS, { ...HOST_ICONS, name: "renamed" }),
        ).toBe(false);
    });

    it.each([
        [
            "an actor's artwork differs",
            {
                actors: { Person: "<new person/>", Robot: "<robot/>" },
                workObjects: { Document: "<document/>" },
            },
        ],
        [
            "a work object's artwork differs",
            {
                actors: { Person: "<person/>", Robot: "<robot/>" },
                workObjects: { Document: "<new document/>" },
            },
        ],
        [
            "an actor is added",
            {
                actors: {
                    Person: "<person/>",
                    Robot: "<robot/>",
                    Boss: "<boss/>",
                },
                workObjects: { Document: "<document/>" },
            },
        ],
        [
            "an actor is missing",
            {
                actors: { Person: "<person/>" },
                workObjects: { Document: "<document/>" },
            },
        ],
        [
            "a work object is added",
            {
                actors: { Person: "<person/>", Robot: "<robot/>" },
                workObjects: { Document: "<document/>", Ticket: "<ticket/>" },
            },
        ],
        [
            "a work object is missing",
            {
                actors: { Person: "<person/>", Robot: "<robot/>" },
                workObjects: {},
            },
        ],
        [
            "the actors are in another order",
            {
                actors: { Robot: "<robot/>", Person: "<person/>" },
                workObjects: { Document: "<document/>" },
            },
        ],
        [
            "an icon moved to the other category",
            {
                actors: { Person: "<person/>" },
                workObjects: { Document: "<document/>", Robot: "<robot/>" },
            },
        ],
    ])("differs when %s", (_case, icons) => {
        expect(
            sameStoryIconSet(HOST_ICONS, { name: "host icons", ...icons }),
        ).toBe(false);
    });

    it("differs when the work objects are in another order", () => {
        const before: IconSetExportConfiguration = {
            name: "",
            actors: {},
            workObjects: { Document: "<document/>", Ticket: "<ticket/>" },
        };

        expect(
            sameStoryIconSet(before, {
                name: "",
                actors: {},
                workObjects: { Ticket: "<ticket/>", Document: "<document/>" },
            }),
        ).toBe(false);
    });

    it("is the same for names that look like integers in either order, because the file writes them in one", () => {
        expect(
            sameStoryIconSet(
                {
                    name: "",
                    actors: { "2": "<two/>", "1": "<one/>" },
                    workObjects: {},
                },
                {
                    name: "",
                    actors: { "1": "<one/>", "2": "<two/>" },
                    workObjects: {},
                },
            ),
        ).toBe(true);
    });

    it("writes a story document without icons as the empty icon set without a name", () => {
        expect(EMPTY_STORY_ICON_SET).toEqual({
            name: "",
            actors: {},
            workObjects: {},
        });
        expect(sameStoryIconSet(undefined, EMPTY_STORY_ICON_SET)).toBe(true);
        expect(sameStoryIconSet(EMPTY_STORY_ICON_SET, undefined)).toBe(true);
        expect(sameStoryIconSet(undefined, undefined)).toBe(true);
        expect(sameStoryIconSet(undefined, HOST_ICONS)).toBe(false);
        expect(sameStoryIconSet(HOST_ICONS, undefined)).toBe(false);
    });

    it("cannot be changed through the empty icon set", () => {
        expect(Object.isFrozen(EMPTY_STORY_ICON_SET)).toBe(true);
        expect(Object.isFrozen(EMPTY_STORY_ICON_SET.actors)).toBe(true);
        expect(Object.isFrozen(EMPTY_STORY_ICON_SET.workObjects)).toBe(true);
    });
});

describe("the icon set a story export writes (ADR ICO-4)", () => {
    const catalog: Record<string, string> = {
        Person: "<catalog person/>",
        Robot: "<robot/>",
        Coin: "<coin/>",
        toString: "<inherited/>",
    };
    const artworkFor = (iconName: string) =>
        Object.prototype.hasOwnProperty.call(catalog, iconName)
            ? catalog[iconName]
            : undefined;

    it("is the icon set as it stands when every used icon is in it", () => {
        expect(
            storyIconSetForExport(
                HOST_ICONS,
                { actors: ["Person", "Robot"], workObjects: ["Document"] },
                artworkFor,
            ),
        ).toEqual(HOST_ICONS);
    });

    it("adds a used icon the icon set lacks to its category, with the artwork of the icon catalog, after the icon set's own icons", () => {
        const exported = storyIconSetForExport(
            {
                name: "host icons",
                actors: { Person: "<person/>" },
                workObjects: { Document: "<document/>" },
            },
            { actors: ["Robot", "Person"], workObjects: ["Coin", "Document"] },
            artworkFor,
        );

        expect(exported).toEqual({
            name: "host icons",
            actors: { Person: "<person/>", Robot: "<robot/>" },
            workObjects: { Document: "<document/>", Coin: "<coin/>" },
        });
        expect(Object.keys(exported!.actors)).toEqual(["Person", "Robot"]);
        expect(Object.keys(exported!.workObjects)).toEqual([
            "Document",
            "Coin",
        ]);
    });

    it("adds an icon used several times once, in the order of first use", () => {
        const exported = storyIconSetForExport(
            { name: "", actors: {}, workObjects: {} },
            { actors: ["Robot", "Person", "Robot"], workObjects: [] },
            artworkFor,
        );

        expect(Object.keys(exported!.actors)).toEqual(["Robot", "Person"]);
    });

    it("leaves out a used icon that has no artwork in the icon catalog", () => {
        expect(
            storyIconSetForExport(
                HOST_ICONS,
                { actors: ["Ghost"], workObjects: ["Ghost"] },
                artworkFor,
            ),
        ).toEqual(HOST_ICONS);
    });

    it("adds a used icon named like an object property as an icon of its own", () => {
        const exported = storyIconSetForExport(
            { name: "", actors: {}, workObjects: {} },
            { actors: ["toString"], workObjects: [] },
            artworkFor,
        );

        expect(Object.keys(exported!.actors)).toEqual(["toString"]);
        expect(
            Object.getOwnPropertyDescriptor(exported!.actors, "toString")
                ?.value,
        ).toBe("<inherited/>");
    });

    it("leaves the icon set it was given unchanged", () => {
        const iconSet = {
            name: "host icons",
            actors: { Person: "<person/>" },
            workObjects: {},
        };

        storyIconSetForExport(
            iconSet,
            { actors: ["Robot"], workObjects: ["Coin"] },
            artworkFor,
        );

        expect(iconSet).toEqual({
            name: "host icons",
            actors: { Person: "<person/>" },
            workObjects: {},
        });
    });

    it("is no icon set when neither the icon set nor the used icons give it an icon", () => {
        expect(
            storyIconSetForExport(
                { name: "named", actors: {}, workObjects: {} },
                { actors: ["Ghost"], workObjects: [] },
                artworkFor,
            ),
        ).toBeUndefined();
    });

    it.each([
        ["an actor", { actors: ["Robot"], workObjects: [] }],
        ["a work object", { actors: [], workObjects: ["Coin"] }],
    ])(
        "is an icon set with the given name when only %s gives it an icon",
        (_case, usedIcons) => {
            expect(
                storyIconSetForExport(
                    { name: "named", actors: {}, workObjects: {} },
                    usedIcons,
                    artworkFor,
                )?.name,
            ).toBe("named");
        },
    );
});
