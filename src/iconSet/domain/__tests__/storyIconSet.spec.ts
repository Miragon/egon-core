import { describe, expect, it } from "vitest";

import type { IconSetExportConfiguration } from "../../../story/domain/iconSet";
import { EMPTY_STORY_ICON_SET, sameStoryIconSet } from "../storyIconSet";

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
