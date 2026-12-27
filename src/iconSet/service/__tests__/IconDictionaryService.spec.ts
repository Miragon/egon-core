import { describe, expect, it } from "vitest";
import { IconDictionaryService } from "../IconDictionaryService";
import { Dictionary } from "../../../story/domain/dictionary";
import {
    ElementType,
    type ElementTypeWithIcon,
} from "../../../story/domain/elementTypes";
import type {
    IconStyle,
    IconStyleSheetPort,
} from "../../domain/ports/IconStyleSheetPort";
import { IconSetImportExportService } from "../IconSetImportExportService";
import type { IconSet } from "../../../story/domain/iconSet";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";
import {
    DomPurifyIconSanitizer,
    INERT_ICON_SVG,
} from "../../infrastructure/DomPurifyIconSanitizer";

/**
 * A dotted icon name must still yield a valid CSS class, and the published
 * class must be the one the palette looks up. Injection itself is covered by
 * IconCssInjector.spec.ts.
 */
class RecordingStyleSheetPort implements IconStyleSheetPort {
    /** Every style since the last clear, in order, repeats included. */
    readonly calls: Array<[string, string]> = [];
    /** Every batch since the last clear, in order. */
    readonly batches: IconStyle[][] = [];

    addIconStyles(styles: readonly IconStyle[]): void {
        this.batches.push([...styles]);
        styles.forEach(({ cssClassName, artwork }) =>
            this.calls.push([cssClassName, artwork]),
        );
    }

    clearIconStyles(): void {
        this.calls.length = 0;
        this.batches.length = 0;
    }
}

function iconSet(
    actors: Record<string, string>,
    workObjects: Record<string, string>,
    name = "icons",
): IconSet {
    return {
        name,
        actors: Dictionary.fromRecord(actors),
        workObjects: Dictionary.fromRecord(workObjects),
    };
}

function selectedDictionary(
    service: IconDictionaryService,
    elementType: ElementTypeWithIcon,
): Dictionary<string> {
    return elementType === ElementType.ACTOR
        ? service.getActorsDictionary()
        : service.getWorkObjectsDictionary();
}

describe("IconDictionaryService CSS class generation", () => {
    describe("addIconsToCss", () => {
        it("hands each icon to the port under its own class", () => {
            const port = new RecordingStyleSheetPort();
            const service = new IconDictionaryService(
                port,
                passThroughIconSanitizer,
            );
            const icons = new Dictionary<string>();
            icons.set("my.icon.v2", "<svg/>");

            service.addIconsToCss(icons);

            expect(port.calls).toEqual([
                ["egon-icon-my_2e_icon_2e_v2", "<svg/>"],
            ]);
        });

        // Icon names are case-sensitive (ADR ICO-1): one class for both
        // would show one artwork for two icons.
        it("hands two icons whose names differ only in case two classes", () => {
            const port = new RecordingStyleSheetPort();
            const service = new IconDictionaryService(
                port,
                passThroughIconSanitizer,
            );
            const icons = new Dictionary<string>();
            icons.set("Folder", "<svg>upper</svg>");
            icons.set("folder", "<svg>lower</svg>");

            service.addIconsToCss(icons);

            expect(port.calls).toEqual([
                ["egon-icon-Folder", "<svg>upper</svg>"],
                ["egon-icon-folder", "<svg>lower</svg>"],
            ]);
        });
    });

    /** Two services on one page must keep separate icon pools (ADR ARC-5). */
    describe("custom-icon isolation between instances", () => {
        it("keeps an icon added to one service out of another", () => {
            const serviceA = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            const serviceB = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );

            serviceA.upsertIconForType(
                ElementType.WORK_OBJECT,
                "onlyInA",
                "<svg/>",
            );

            expect(serviceA.getFullDictionary().has("onlyInA")).toBe(true);
            expect(serviceB.getFullDictionary().has("onlyInA")).toBe(false);
            expect(serviceB.getIconSource("onlyInA")).toBe("");
        });
    });

    /**
     * An icon set selected before the host registrations are restored keeps
     * icons the restored catalog lacks; they must still resolve through the
     * selected-dictionary fallback.
     */
    describe("getIconSource fallback resolution", () => {
        it("returns '' for a name that is in no dictionary", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );

            expect(service.getIconSource("missing")).toBe("");
        });

        it("finds an icon present only in a selected dictionary", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );

            service.importDocumentIconSet(
                iconSet({}, { onlySelected: "<svg/>" }, "story A"),
            );
            service.restoreHostRegistrations(
                new IconDictionaryService(
                    new RecordingStyleSheetPort(),
                    passThroughIconSanitizer,
                ).hostRegistrations(),
            );

            expect(service.getFullDictionary().has("onlySelected")).toBe(false);
            expect(service.getIconSource("onlySelected")).toBe("<svg/>");
        });
    });

    describe("icon-set replacement", () => {
        it.each(["actor", "work object"])(
            "refreshes a re-imported %s in the pool, selection, export, and CSS",
            (category) => {
                const port = new RecordingStyleSheetPort();
                const service = new IconDictionaryService(
                    port,
                    passThroughIconSanitizer,
                );
                const importer = new IconSetImportExportService(service);
                const firstActors: Record<string, string> =
                    category === "actor" ? { Same: "<svg>A</svg>" } : {};
                const firstWorkObjects: Record<string, string> =
                    category === "work object" ? { Same: "<svg>A</svg>" } : {};
                const secondActors: Record<string, string> =
                    category === "actor" ? { Same: "<svg>B</svg>" } : {};
                const secondWorkObjects: Record<string, string> =
                    category === "work object" ? { Same: "<svg>B</svg>" } : {};

                service.updateIconRegistries(
                    iconSet(firstActors, firstWorkObjects, "first"),
                );
                service.updateIconRegistries(
                    iconSet(secondActors, secondWorkObjects, "second"),
                );

                expect(service.getIconSource("Same")).toBe("<svg>B</svg>");
                expect(service.getFullDictionary().get("Same")).toBe(
                    "<svg>B</svg>",
                );
                expect(importer.getCurrentConfigurationForExport()).toEqual({
                    name: "second",
                    actors: secondActors,
                    workObjects: secondWorkObjects,
                });
                expect(port.calls[port.calls.length - 1]).toEqual([
                    "egon-icon-Same",
                    "<svg>B</svg>",
                ]);
            },
        );

        it("keeps historical pool entries while replacing the selected set", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            const importer = new IconSetImportExportService(service);
            service.updateIconRegistries(
                iconSet({ Old: "<svg>old</svg>" }, {}),
            );

            service.updateIconRegistries(
                iconSet({}, { Current: "<svg>current</svg>" }, "current"),
            );

            expect(service.getFullDictionary().toRecord()).toEqual({
                Old: "<svg>old</svg>",
                Current: "<svg>current</svg>",
            });
            expect(importer.getCurrentConfigurationForExport()).toEqual({
                name: "current",
                actors: {},
                workObjects: { Current: "<svg>current</svg>" },
            });
        });

        it("is stable across repeated identical imports", () => {
            const port = new RecordingStyleSheetPort();
            const service = new IconDictionaryService(
                port,
                passThroughIconSanitizer,
            );
            const imported = iconSet(
                { Person: "<svg>person</svg>" },
                { Document: "<svg>document</svg>" },
            );

            service.updateIconRegistries(imported);
            service.updateIconRegistries(imported);

            expect(service.getFullDictionary().toRecord()).toEqual({
                Person: "<svg>person</svg>",
                Document: "<svg>document</svg>",
            });
            expect(port.calls).toHaveLength(4);
            expect(port.calls.slice(0, 2)).toEqual(port.calls.slice(2));
        });

        it("uses the actor value when categories share an icon name", () => {
            const port = new RecordingStyleSheetPort();
            const service = new IconDictionaryService(
                port,
                passThroughIconSanitizer,
            );

            service.updateIconRegistries(
                iconSet(
                    { Shared: "<svg>actor</svg>" },
                    { Shared: "<svg>work-object</svg>" },
                ),
            );

            expect(service.getIconSource("Shared")).toBe("<svg>actor</svg>");
            expect(port.calls).toEqual([
                ["egon-icon-Shared", "<svg>actor</svg>"],
            ]);
            expect(service.getActorsDictionary().get("Shared")).toBe(
                "<svg>actor</svg>",
            );
            expect(service.getWorkObjectsDictionary().get("Shared")).toBe(
                "<svg>work-object</svg>",
            );
        });
    });

    describe("add-icon upsert", () => {
        it.each([
            ["actor", ElementType.ACTOR],
            ["work object", ElementType.WORK_OBJECT],
        ] as const)(
            "refreshes the %s pool and selection through add, replace, remove, and re-add",
            (_category, type) => {
                const service = new IconDictionaryService(
                    new RecordingStyleSheetPort(),
                    passThroughIconSanitizer,
                );
                service.updateIconRegistries(
                    iconSet(
                        { UnrelatedActor: "<svg>actor</svg>" },
                        { UnrelatedObject: "<svg>object</svg>" },
                    ),
                );

                expect(
                    service.upsertIconForType(
                        type,
                        "Changing",
                        "<svg><circle/></svg>",
                    ),
                ).toBe("<svg><circle/></svg>");
                service.upsertIconForType(
                    type,
                    "Changing",
                    "<svg><rect/></svg>",
                );
                service.unregisterIconForType(type, "Changing");

                expect(service.getIconSource("Changing")).toBe(
                    "<svg><rect/></svg>",
                );
                expect(
                    service.iconOffers(type).map((offer) => offer.iconName),
                ).not.toContain("Changing");

                service.upsertIconForType(
                    type,
                    "Changing",
                    "<svg><polygon/></svg>",
                );

                expect(service.getIconSource("Changing")).toBe(
                    "<svg><polygon/></svg>",
                );
                expect(service.getFullDictionary().get("Changing")).toBe(
                    "<svg><polygon/></svg>",
                );
                expect(selectedDictionary(service, type).get("Changing")).toBe(
                    "<svg><polygon/></svg>",
                );
                expect(
                    service.getActorsDictionary().get("UnrelatedActor"),
                ).toBe("<svg>actor</svg>");
                expect(
                    service.getWorkObjectsDictionary().get("UnrelatedObject"),
                ).toBe("<svg>object</svg>");
            },
        );

        it("refreshes both selected categories for a shared name without adding unrelated membership", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet(
                    { Shared: "<svg>old actor</svg>", ActorOnly: "<svg/>" },
                    { Shared: "<svg>old object</svg>", ObjectOnly: "<svg/>" },
                ),
            );

            service.upsertIconForType(
                ElementType.WORK_OBJECT,
                "Shared",
                "<svg>latest</svg>",
            );
            service.upsertIconForType(
                ElementType.ACTOR,
                "ActorOnly",
                "<svg>new actor</svg>",
            );

            expect(service.getIconSource("Shared")).toBe("<svg>latest</svg>");
            expect(service.getActorsDictionary().get("Shared")).toBe(
                "<svg>latest</svg>",
            );
            expect(service.getWorkObjectsDictionary().get("Shared")).toBe(
                "<svg>latest</svg>",
            );
            expect(service.getWorkObjectsDictionary().has("ActorOnly")).toBe(
                false,
            );
            expect(service.getActorsDictionary().has("ObjectOnly")).toBe(false);
        });

        it("keeps a replaced icon where the order put it, in both categories", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet(
                    { Shared: "<svg>old</svg>", Person: "<svg/>" },
                    { Shared: "<svg>old</svg>", Document: "<svg/>" },
                ),
            );

            service.upsertIconForType(
                ElementType.ACTOR,
                "Shared",
                "<svg>new</svg>",
            );

            expect(service.getActorsDictionary().keysArray()).toEqual([
                "Shared",
                "Person",
            ]);
            expect(service.getWorkObjectsDictionary().keysArray()).toEqual([
                "Shared",
                "Document",
            ]);
        });

        it("registers an icon whose icon name contains an element type verbatim", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet({ Person: "<svg>person</svg>" }, {}),
            );

            service.upsertIconForType(
                ElementType.ACTOR,
                "domainStory:actorBoss",
                "<svg>boss</svg>",
            );

            expect(service.getActorsDictionary().toRecord()).toEqual({
                Person: "<svg>person</svg>",
                "domainStory:actorBoss": "<svg>boss</svg>",
            });
            expect(service.getIconSource("domainStory:actorBoss")).toBe(
                "<svg>boss</svg>",
            );
        });

        it("unregisters it again", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet(
                    {},
                    {
                        Document: "<svg>document</svg>",
                        "domainStory:workObjectInvoice": "<svg>invoice</svg>",
                    },
                ),
            );

            service.unregisterIconForType(
                ElementType.WORK_OBJECT,
                "domainStory:workObjectInvoice",
            );

            expect(service.getWorkObjectsDictionary().toRecord()).toEqual({
                Document: "<svg>document</svg>",
            });
        });

        it("rejects an element type without icons before changing any dictionary", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet({ Existing: "<svg>actor</svg>" }, {}),
            );
            const before = {
                pool: service.getFullDictionary().toRecord(),
                actors: service.getActorsDictionary().toRecord(),
                workObjects: service.getWorkObjectsDictionary().toRecord(),
            };

            expect(() =>
                service.upsertIconForType(
                    ElementType.ACTIVITY,
                    "ValidName",
                    "<svg>new</svg>",
                ),
            ).toThrow("Unsupported icon element type");
            expect({
                pool: service.getFullDictionary().toRecord(),
                actors: service.getActorsDictionary().toRecord(),
                workObjects: service.getWorkObjectsDictionary().toRecord(),
            }).toEqual(before);
        });

        it("finishes sanitization before mutating existing entries", () => {
            const sanitizer = {
                sanitize(source: string): string {
                    if (source === "rejected") {
                        throw new Error("sanitization failed");
                    }
                    return source;
                },
                prepareForRendering(source: string): string {
                    return source;
                },
            };
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                sanitizer,
            );
            service.upsertIconForType(
                ElementType.ACTOR,
                "Existing",
                "<svg>old</svg>",
            );

            expect(() =>
                service.upsertIconForType(
                    ElementType.ACTOR,
                    "Existing",
                    "rejected",
                ),
            ).toThrow("sanitization failed");
            expect(service.getFullDictionary().toRecord()).toEqual({
                Existing: "<svg>old</svg>",
            });
            expect(service.getActorsDictionary().toRecord()).toEqual({
                Existing: "<svg>old</svg>",
            });
            expect(service.getWorkObjectsDictionary().toRecord()).toEqual({});
        });
    });

    describe("explicit selection order", () => {
        it("applies an exact permutation without changing artwork", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet({ First: "<svg>1</svg>", Second: "<svg>2</svg>" }, {}),
            );

            expect(service.setIconOrder("actor", ["Second", "First"])).toBe(
                true,
            );
            expect(service.getActorsDictionary().keysArray()).toEqual([
                "Second",
                "First",
            ]);
            expect(service.getActorsDictionary().get("First")).toBe(
                "<svg>1</svg>",
            );
            expect(service.setIconOrder("actor", ["Second", "First"])).toBe(
                false,
            );
        });

        it.each([
            ["duplicates", ["First", "First"]],
            ["missing", ["First"]],
            ["extra", ["First", "Second", "Third"]],
        ])("rejects %s before mutation", (_name, order) => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet({ First: "1", Second: "2" }, {}),
            );

            expect(() => service.setIconOrder("actor", order)).toThrow();
            expect(service.getActorsDictionary().keysArray()).toEqual([
                "First",
                "Second",
            ]);
        });

        it("rejects a category that is neither actor nor work object", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );

            expect(() => service.setIconOrder("tree" as never, [])).toThrow(
                new TypeError("Unknown icon category: tree"),
            );
        });
    });

    describe("icon offers", () => {
        it("offers the icons of the icon set per element type in their order", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet(
                    { Person: "<svg/>", System: "<svg/>" },
                    { Document: "<svg/>", Person: "<svg/>" },
                ),
            );

            expect(service.iconOffers(ElementType.ACTOR)).toEqual([
                { iconName: "Person", type: "domainStory:actorPerson" },
                { iconName: "System", type: "domainStory:actorSystem" },
            ]);
            expect(service.iconOffers(ElementType.WORK_OBJECT)).toEqual([
                {
                    iconName: "Document",
                    type: "domainStory:workObjectDocument",
                },
                { iconName: "Person", type: "domainStory:workObjectPerson" },
            ]);

            service.setIconOrder("actor", ["System", "Person"]);
            service.setIconOrder("workObject", ["Person", "Document"]);

            expect(service.iconOffers(ElementType.ACTOR)).toEqual([
                { iconName: "System", type: "domainStory:actorSystem" },
                { iconName: "Person", type: "domainStory:actorPerson" },
            ]);
            expect(service.iconOffers(ElementType.WORK_OBJECT)).toEqual([
                { iconName: "Person", type: "domainStory:workObjectPerson" },
                {
                    iconName: "Document",
                    type: "domainStory:workObjectDocument",
                },
            ]);
        });
    });

    describe("type validation", () => {
        it("throws before mutating dictionaries on unsupported unregister", () => {
            const service = new IconDictionaryService(
                new RecordingStyleSheetPort(),
                passThroughIconSanitizer,
            );
            service.updateIconRegistries(
                iconSet(
                    { Person: "<svg>person</svg>" },
                    { Document: "<svg>document</svg>" },
                ),
            );
            const actorsBefore = service.getActorsDictionary().toRecord();
            const workObjectsBefore = service
                .getWorkObjectsDictionary()
                .toRecord();

            expect(() =>
                service.unregisterIconForType(ElementType.ACTIVITY, "Person"),
            ).toThrow("Unsupported icon element type");
            expect(service.getActorsDictionary().toRecord()).toEqual(
                actorsBefore,
            );
            expect(service.getWorkObjectsDictionary().toRecord()).toEqual(
                workObjectsBefore,
            );
        });
    });
});

describe("IconDictionaryService icon-content boundary", () => {
    const unsafe =
        '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__egonExecuted=true"><script>window.__egonExecuted=true</script><path d="M0 0h10v10z"/></svg>';

    it("stores, publishes, and exports sanitized copies of imported dictionaries", () => {
        const port = new RecordingStyleSheetPort();
        const sanitizer = new DomPurifyIconSanitizer();
        const service = new IconDictionaryService(port, sanitizer);
        const importer = new IconSetImportExportService(service);
        const incoming = iconSet({ Person: unsafe }, {}, "unsafe-import");

        service.updateIconRegistries(incoming);
        const stored = service.getIconSource("Person");

        expect(stored).toContain("<path");
        expect(stored).not.toMatch(/onload|script|__egonExecuted/);
        expect(port.calls.at(-1)?.[1]).toBe(stored);
        expect(
            importer.getCurrentConfigurationForExport()?.actors["Person"],
        ).toBe(stored);

        // The caller still owns `incoming`; later mutation must not alter the
        // selected set retained by the service.
        incoming.actors.delete("Person");
        incoming.actors.set("Person", "<svg>changed by caller</svg>");
        expect(service.getIconSource("Person")).toBe(stored);
        expect(service.getActorsDictionary().get("Person")).toBe(stored);
    });

    it("sanitizes CSS publication", () => {
        const port = new RecordingStyleSheetPort();
        const service = new IconDictionaryService(
            port,
            new DomPurifyIconSanitizer(),
        );

        const directCss = new Dictionary<string>();
        directCss.set("Published", unsafe);
        service.addIconsToCss(directCss);

        expect(port.calls.at(-1)?.[1]).not.toMatch(
            /onload|script|__egonExecuted/,
        );
    });

    it("stores and returns sanitized replacement artwork, including the inert fallback", () => {
        const service = new IconDictionaryService(
            new RecordingStyleSheetPort(),
            new DomPurifyIconSanitizer(),
        );

        const safe = service.upsertIconForType(
            ElementType.ACTOR,
            "Changing",
            unsafe,
        );
        expect(safe).toContain("<path");
        expect(safe).not.toMatch(/onload|script|__egonExecuted/);
        expect(service.getIconSource("Changing")).toBe(safe);

        const fallback = service.upsertIconForType(
            ElementType.ACTOR,
            "Changing",
            "<svg><path></svg>",
        );
        expect(fallback).toBe(INERT_ICON_SVG);
        expect(service.getFullDictionary().get("Changing")).toBe(
            INERT_ICON_SVG,
        );
        expect(service.getActorsDictionary().get("Changing")).toBe(
            INERT_ICON_SVG,
        );
    });
});

describe("IconDictionaryService host registrations and story documents (ADR ICO-7)", () => {
    function aService(port = new RecordingStyleSheetPort()) {
        return new IconDictionaryService(port, passThroughIconSanitizer);
    }

    it("carries over the artwork and the icon set the host registered, not the artwork a story document brought", () => {
        const service = aService();
        service.updateIconRegistries(
            iconSet({ Person: "<person/>" }, { Document: "<doc/>" }, "host"),
        );
        service.upsertIconForType(ElementType.ACTOR, "Added", "<added/>");
        service.importDocumentIconSet(
            iconSet({ Boss: "<boss/>" }, {}, "story A"),
        );

        const carried = service.hostRegistrations();

        expect(carried.artwork().toRecord()).toEqual({
            Person: "<person/>",
            Document: "<doc/>",
            Added: "<added/>",
        });
        expect(carried.iconSetFor(undefined).name).toBe("host");
    });

    it("selects a story document's own icon set and shows its artwork", () => {
        const service = aService();
        service.updateIconRegistries(iconSet({ Person: "<person/>" }, {}));

        const selected = service.importDocumentIconSet(
            iconSet({ Boss: "<boss/>" }, { Ticket: "<ticket/>" }, "story A"),
        );

        expect(selected.name).toBe("story A");
        expect(service.getIconSetName()).toBe("story A");
        expect(service.getActorsDictionary().toRecord()).toEqual({
            Boss: "<boss/>",
        });
        expect(service.getWorkObjectsDictionary().toRecord()).toEqual({
            Ticket: "<ticket/>",
        });
        expect(service.getIconSource("Boss")).toBe("<boss/>");
    });

    it("selects the icon set the host chose last for a story document without one", () => {
        const service = aService();
        service.updateIconRegistries(
            iconSet({ Person: "<person/>" }, { Document: "<doc/>" }, "host"),
        );
        service.importDocumentIconSet(
            iconSet({ Boss: "<boss/>" }, {}, "story A"),
        );

        const selected = service.importDocumentIconSet(undefined);

        expect(selected.name).toBe("host");
        expect(service.getIconSetName()).toBe("host");
        expect(service.getActorsDictionary().toRecord()).toEqual({
            Person: "<person/>",
        });
        expect(service.getWorkObjectsDictionary().toRecord()).toEqual({
            Document: "<doc/>",
        });
    });

    it("keeps the shown story's icon-set name in the selection, and the host's earlier name as its choice, when the host chooses a set without a name", () => {
        const service = aService();
        service.updateIconRegistries(
            iconSet({ Person: "<person/>" }, {}, "host"),
        );
        service.importDocumentIconSet(
            iconSet({ Boss: "<boss/>" }, {}, "story A"),
        );

        service.updateIconRegistries({
            actors: Dictionary.fromRecord({ Clerk: "<clerk/>" }),
            workObjects: new Dictionary<string>(),
        });

        expect(service.getIconSetName()).toBe("story A");
        expect(service.getActorsDictionary().toRecord()).toEqual({
            Clerk: "<clerk/>",
        });
        expect(service.hostRegistrations().iconSetFor(undefined).name).toBe(
            "host",
        );
    });

    it("restores the host's registrations into a new session, published to CSS", () => {
        const previous = aService();
        previous.updateIconRegistries(iconSet({ Person: "<person/>" }, {}));
        previous.importDocumentIconSet(iconSet({ Boss: "<boss/>" }, {}));
        const port = new RecordingStyleSheetPort();
        const next = aService(port);

        next.restoreHostRegistrations(previous.hostRegistrations());

        expect(next.getFullDictionary().toRecord()).toEqual({
            Person: "<person/>",
        });
        expect(next.getIconSource("Boss")).toBe("");
        expect(port.calls).toEqual([["egon-icon-Person", "<person/>"]]);
        expect(
            next.importDocumentIconSet(undefined).actors.keysArray(),
        ).toEqual(["Person"]);
    });

    it("restoring host registrations adds every icon's style in one batch", () => {
        const previous = aService();
        previous.updateIconRegistries(
            iconSet(
                { Person: "<person/>", Clerk: "<clerk/>" },
                { Document: "<document/>" },
            ),
        );
        const port = new RecordingStyleSheetPort();
        const next = aService(port);

        next.restoreHostRegistrations(previous.hostRegistrations());

        expect(port.batches).toEqual([
            [
                {
                    cssClassName: "egon-icon-Person",
                    artwork: "<person/>",
                },
                {
                    cssClassName: "egon-icon-Clerk",
                    artwork: "<clerk/>",
                },
                {
                    cssClassName: "egon-icon-Document",
                    artwork: "<document/>",
                },
            ],
        ]);
    });

    it("publishes only the host's registrations when it restores them over a story document's artwork", () => {
        const port = new RecordingStyleSheetPort();
        const service = aService(port);
        service.updateIconRegistries(iconSet({ Person: "<person/>" }, {}));
        service.importDocumentIconSet(iconSet({ Boss: "<boss/>" }, {}));

        service.restoreHostRegistrations(service.hostRegistrations());

        expect(port.calls).toEqual([["egon-icon-Person", "<person/>"]]);
    });

    it("sanitizes the host's registrations it restores", () => {
        const unsafe =
            '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__egonExecuted=true"><path d="M0 0h10v10z"/></svg>';
        const previous = aService();
        previous.updateIconRegistries(iconSet({ Person: unsafe }, {}));
        const next = new IconDictionaryService(
            new RecordingStyleSheetPort(),
            new DomPurifyIconSanitizer(),
        );

        next.restoreHostRegistrations(previous.hostRegistrations());

        expect(next.getIconSource("Person")).toContain("<path");
        expect(next.getIconSource("Person")).not.toMatch(/onload/);
        expect(
            next.importDocumentIconSet(undefined).actors.get("Person"),
        ).not.toMatch(/onload/);
    });

    it("has artwork for an icon the host registered or the shown story document brought, and for none an earlier story document brought", () => {
        const service = aService();
        service.updateIconRegistries(iconSet({ Person: "<person/>" }, {}));
        service.importDocumentIconSet(iconSet({ Boss: "<boss/>" }, {}));
        const registrations = service.hostRegistrations();
        service.restoreHostRegistrations(registrations);
        service.importDocumentIconSet(iconSet({}, { Ticket: "<ticket/>" }));

        expect(service.hasArtwork("Person")).toBe(true);
        expect(service.hasArtwork("Ticket")).toBe(true);
        expect(service.hasArtwork("Boss")).toBe(false);
    });

    it("names the icons a story document's references may resolve to, without those an earlier story document brought", () => {
        const service = aService();
        service.updateIconRegistries(iconSet({ Person: "<person/>" }, {}));
        service.importDocumentIconSet(iconSet({ Boss: "<boss/>" }, {}));

        const names = service.resolvableIconNames(
            iconSet({}, { Ticket: "<ticket/>" }),
        );

        expect([...names].sort()).toEqual(["Person", "Ticket"]);
    });
});
