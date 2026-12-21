import { beforeEach, describe, expect, it } from "vitest";
import { IconDictionaryService } from "../IconDictionaryService";
import {
    FileConfiguration,
    IconSetImportExportService,
} from "../IconSetImportExportService";
import { IconStyleSheetPort } from "../../domain/ports/IconStyleSheetPort";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";
import { ElementTypes } from "../../../story/domain/elementTypes";
import { Dictionary } from "../../../story/domain/dictionary";
import type { UsedIconList } from "../../../story/domain/UsedIconList";

// This suite exercises import/export, not CSS injection.
const noopStyleSheet: IconStyleSheetPort = {
    addIconStyle() {},
    clearIconStyles() {},
};

/**
 * Dotted icon names must survive createIconSetConfiguration → loadConfiguration
 * → export verbatim. Each case gets a fresh IconDictionaryService, so the icon
 * pool starts empty.
 */
function iconSet(
    actors: Record<string, string>,
    workObjects: Record<string, string>,
    name = "",
): FileConfiguration {
    return { name, actors, workObjects };
}

describe("IconSetImportExportService dot-named icons", () => {
    let dictionaryService: IconDictionaryService;
    let service: IconSetImportExportService;

    beforeEach(() => {
        dictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        service = new IconSetImportExportService(dictionaryService);
    });

    it("keeps a dot-containing key untruncated in createIconSetConfiguration", () => {
        const config = service.createIconSetConfiguration(
            iconSet({ "alpha.icon.v1": "<svg/>" }, {}),
        );

        expect(config.actors.has("alpha.icon.v1")).toBe(true);
    });

    it("loads a dot-named actor without silently dropping it", () => {
        service.loadConfiguration(
            service.createIconSetConfiguration(
                iconSet(
                    { "beta.icon.v2": "<svg/>" },
                    { "gamma.object.v1": "<svg/>" },
                ),
            ),
        );

        expect(
            dictionaryService.getActorsDictionary().has("beta.icon.v2"),
        ).toBe(true);
    });

    it("round-trips a dot-named icon through export verbatim", () => {
        service.loadConfiguration(
            service.createIconSetConfiguration(
                iconSet(
                    { "delta.icon.v3": "<svg/>" },
                    { "epsilon.object.v2": "<svg/>" },
                    "round-trip-set",
                ),
            ),
        );

        const exported = service.getCurrentConfigurationForExport();

        expect(exported).toBeDefined();
        expect(Object.keys(exported!.actors)).toContain("delta.icon.v3");
    });

    it("replaces (does not merge) the selected icon set on import", () => {
        service.loadConfiguration(
            service.createIconSetConfiguration(
                iconSet({ PersonA1: "<svg/>" }, { DocA1: "<svg/>" }),
            ),
        );
        service.loadConfiguration(
            service.createIconSetConfiguration(
                iconSet({ RobotB1: "<svg/>" }, { DocB1: "<svg/>" }),
            ),
        );

        expect(dictionaryService.getActorsDictionary().keysArray()).toEqual([
            "RobotB1",
        ]);
    });
});

/**
 * Icon names are verbatim data (ADR ICO-1), even one that holds an element
 * type.
 */
describe("IconSetImportExportService icon names holding an element type", () => {
    let service: IconSetImportExportService;

    beforeEach(() => {
        service = new IconSetImportExportService(
            new IconDictionaryService(noopStyleSheet, passThroughIconSanitizer),
        );
    });

    it("exports an icon name that holds an element type verbatim", () => {
        service.loadConfiguration({
            name: "element types in names",
            actors: Dictionary.fromRecord({
                "domainStory:actorAgent": "<svg/>",
            }),
            workObjects: Dictionary.fromRecord({
                "FilledIn domainStory:workObject": "<svg/>",
            }),
        });

        expect(service.getCurrentConfigurationForExport()).toEqual({
            name: "element types in names",
            actors: { "domainStory:actorAgent": "<svg/>" },
            workObjects: { "FilledIn domainStory:workObject": "<svg/>" },
        });
    });
});

/**
 * A half-empty icon set is legal; the populated half must survive export.
 */
describe("IconSetImportExportService half-empty icon sets", () => {
    let dictionaryService: IconDictionaryService;
    let service: IconSetImportExportService;

    beforeEach(() => {
        dictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        service = new IconSetImportExportService(dictionaryService);
    });

    function load(config: FileConfiguration) {
        service.loadConfiguration(service.createIconSetConfiguration(config));
    }

    it("exports a set that has only actors", () => {
        load(iconSet({ Person: "<svg/>" }, {}, "actors-only"));

        const exported = service.getCurrentConfigurationForExport();

        expect(exported).toEqual({
            name: "actors-only",
            actors: { Person: "<svg/>" },
            workObjects: {},
        });
    });

    it("exports a set that has only work objects", () => {
        load(iconSet({}, { Document: "<svg/>" }, "objects-only"));

        const exported = service.getCurrentConfigurationForExport();

        expect(exported).toEqual({
            name: "objects-only",
            actors: {},
            workObjects: { Document: "<svg/>" },
        });
    });

    it("still reports nothing for a genuinely empty set", () => {
        load(iconSet({}, {}, "empty"));

        // `undefined` is what makes the export fall back to EMPTY_STORY_ICON_SET.
        expect(service.getCurrentConfigurationForExport()).toBeUndefined();
    });
});

describe("IconSetImportExportService story export", () => {
    let dictionaryService: IconDictionaryService;
    let service: IconSetImportExportService;

    beforeEach(() => {
        dictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        service = new IconSetImportExportService(dictionaryService);
    });

    function load(config: FileConfiguration) {
        service.loadConfiguration(service.createIconSetConfiguration(config));
    }

    it("retains live actor and work-object assets removed from the selection", () => {
        load(
            iconSet(
                { Person: "<person/>" },
                { Document: "<document/>" },
                "retained-assets",
            ),
        );
        dictionaryService.unregisterIconForType(ElementTypes.ACTOR, "Person");
        dictionaryService.unregisterIconForType(
            ElementTypes.WORKOBJECT,
            "Document",
        );

        expect(
            service.getConfigurationForStoryExport({
                actors: ["Person"],
                workObjects: ["Document"],
            }),
        ).toEqual({
            name: "retained-assets",
            actors: { Person: "<person/>" },
            workObjects: { Document: "<document/>" },
        });
    });

    it("keeps selected icons, supplements only missing live references, and excludes historical extras", () => {
        load(
            iconSet(
                { Person: "<person/>", Unused: "<unused/>" },
                { Document: "<document/>" },
                "first",
            ),
        );
        load(iconSet({ Robot: "<robot/>" }, {}, "replacement"));

        expect(
            service.getConfigurationForStoryExport({
                actors: ["Person", "Person", "Robot"],
                workObjects: ["Document"],
            }),
        ).toEqual({
            name: "replacement",
            actors: { Robot: "<robot/>", Person: "<person/>" },
            workObjects: { Document: "<document/>" },
        });
    });

    it.each(["toString", "constructor", "__proto__"])(
        "exports the artwork of a used icon named %s that left the selection",
        (name) => {
            load(iconSet({ [name]: "<inherited/>" }, {}, "first"));
            load(iconSet({ Robot: "<robot/>" }, {}, "replacement"));

            const exported = service.getConfigurationForStoryExport({
                actors: [name],
                workObjects: [],
            });

            expect(Object.keys(exported!.actors)).toEqual(["Robot", name]);
            expect(
                Object.getOwnPropertyDescriptor(exported!.actors, name)?.value,
            ).toBe("<inherited/>");
        },
    );

    it("retains dotted live names after an empty replacement", () => {
        load(iconSet({ "person.v2": "<person/>" }, {}, "dotted"));
        load(iconSet({}, {}, "empty-selection"));

        expect(
            service.getConfigurationForStoryExport({
                actors: ["person.v2", "person.v2"],
                workObjects: [],
            }),
        ).toEqual({
            name: "empty-selection",
            actors: { "person.v2": "<person/>" },
            workObjects: {},
        });
    });

    it("does not alter the selection while preparing a story export", () => {
        load(iconSet({ Person: "<person/>" }, {}, "original"));
        load(iconSet({ Robot: "<robot/>" }, {}, "replacement"));
        const selectedActors = dictionaryService.getActorsDictionary();
        const selectedWorkObjects =
            dictionaryService.getWorkObjectsDictionary();

        service.getConfigurationForStoryExport({
            actors: ["Person"],
            workObjects: [],
        });

        expect(dictionaryService.getActorsDictionary()).toBe(selectedActors);
        expect(dictionaryService.getWorkObjectsDictionary()).toBe(
            selectedWorkObjects,
        );
        expect(dictionaryService.getActorsDictionary().toRecord()).toEqual({
            Robot: "<robot/>",
        });
        expect(dictionaryService.getWorkObjectsDictionary().toRecord()).toEqual(
            {},
        );
        expect(service.getCurrentConfigurationForExport()).toEqual({
            name: "replacement",
            actors: { Robot: "<robot/>" },
            workObjects: {},
        });
    });

    it("still returns undefined when neither selected nor live icons exist", () => {
        load(iconSet({}, {}, "empty"));

        expect(
            service.getConfigurationForStoryExport({
                actors: [],
                workObjects: [],
            }),
        ).toBeUndefined();
    });
});

/**
 * Whether an icon-set edit changed the story document is decided by what an
 * export would write (ADR ICO-6), not by whether the call did anything.
 */
describe("IconSetImportExportService icon-set edits", () => {
    const NO_ICON_USED: UsedIconList = { actors: [], workObjects: [] };

    let dictionaryService: IconDictionaryService;
    let service: IconSetImportExportService;

    beforeEach(() => {
        dictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        service = new IconSetImportExportService(dictionaryService);
        load(
            iconSet(
                { Person: "<person/>", Robot: "<robot/>" },
                { Document: "<document/>" },
                "host icons",
            ),
        );
    });

    function load(config: FileConfiguration) {
        service.loadConfiguration(service.createIconSetConfiguration(config));
    }

    function edit(action: () => void, usedIcons = NO_ICON_USED): boolean {
        return service.storyChangedBy(usedIcons, action);
    }

    it("loading an equal icon set leaves the story document unchanged", () => {
        expect(
            edit(() =>
                load(
                    iconSet(
                        { Person: "<person/>", Robot: "<robot/>" },
                        { Document: "<document/>" },
                        "host icons",
                    ),
                ),
            ),
        ).toBe(false);
    });

    it("loading the same icons without a name keeps the name, so the story document stays unchanged", () => {
        expect(
            edit(() =>
                service.loadConfiguration({
                    actors: Dictionary.fromRecord({
                        Person: "<person/>",
                        Robot: "<robot/>",
                    }),
                    workObjects: Dictionary.fromRecord({
                        Document: "<document/>",
                    }),
                }),
            ),
        ).toBe(false);
    });

    it("loading the same icons under another name changes the story document", () => {
        expect(
            edit(() =>
                load(
                    iconSet(
                        { Person: "<person/>", Robot: "<robot/>" },
                        { Document: "<document/>" },
                        "renamed",
                    ),
                ),
            ),
        ).toBe(true);
    });

    it("loading other icons changes the story document", () => {
        expect(
            edit(() => load(iconSet({ Boss: "<boss/>" }, {}, "host icons"))),
        ).toBe(true);
    });

    it("loading a named empty icon set over an empty one leaves the story document unchanged, because it writes no name without icons", () => {
        load(iconSet({}, {}, ""));

        expect(edit(() => load(iconSet({}, {}, "still empty")))).toBe(false);
    });

    it("adding an icon with the artwork it already has leaves the story document unchanged", () => {
        expect(
            edit(() =>
                dictionaryService.upsertIconForType(
                    ElementTypes.ACTOR,
                    "Person",
                    "<person/>",
                ),
            ),
        ).toBe(false);
    });

    it("adding an icon with new artwork changes the story document", () => {
        expect(
            edit(() =>
                dictionaryService.upsertIconForType(
                    ElementTypes.ACTOR,
                    "Person",
                    "<new person/>",
                ),
            ),
        ).toBe(true);
    });

    it("adding a new icon changes the story document", () => {
        expect(
            edit(() =>
                dictionaryService.upsertIconForType(
                    ElementTypes.WORKOBJECT,
                    "Ticket",
                    "<ticket/>",
                ),
            ),
        ).toBe(true);
    });

    it("removing an icon that is not in the icon set leaves the story document unchanged", () => {
        expect(
            edit(() =>
                dictionaryService.unregisterIconForType(
                    ElementTypes.WORKOBJECT,
                    "Person",
                ),
            ),
        ).toBe(false);
    });

    it("removing an icon no element uses changes the story document", () => {
        expect(
            edit(() =>
                dictionaryService.unregisterIconForType(
                    ElementTypes.ACTOR,
                    "Robot",
                ),
            ),
        ).toBe(true);
    });

    it("removing the last actor icon that an element uses leaves the story document unchanged, because the export still carries it", () => {
        expect(
            edit(
                () =>
                    dictionaryService.unregisterIconForType(
                        ElementTypes.ACTOR,
                        "Robot",
                    ),
                { actors: ["Robot"], workObjects: [] },
            ),
        ).toBe(false);
    });

    it("reordering to the current order leaves the story document unchanged", () => {
        expect(
            edit(() =>
                dictionaryService.setIconOrder("actor", ["Person", "Robot"]),
            ),
        ).toBe(false);
    });

    it("reordering an icon set's actors changes the story document", () => {
        expect(
            edit(() =>
                dictionaryService.setIconOrder("actor", ["Robot", "Person"]),
            ),
        ).toBe(true);
    });

    it("passes a rejected edit's error on and keeps the icon set", () => {
        expect(() =>
            edit(() => dictionaryService.setIconOrder("actor", ["Person"])),
        ).toThrow(/exact permutation/);
        expect(dictionaryService.getActorsDictionary().keysArray()).toEqual([
            "Person",
            "Robot",
        ]);
    });
});

describe("IconSetImportExportService a story document without an icon set", () => {
    it("creates an empty icon set without a name", () => {
        const service = new IconSetImportExportService(
            new IconDictionaryService(noopStyleSheet, passThroughIconSanitizer),
        );

        const created = service.createIconSetConfiguration(undefined);

        expect(created.name).toBe("");
        expect(created.actors.keysArray()).toEqual([]);
        expect(created.workObjects.keysArray()).toEqual([]);
    });
});
