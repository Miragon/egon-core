import { describe, expect, it } from "vitest";

import { Dictionary } from "../../../story/domain/dictionary";
import type { IconSet } from "../../../story/domain/iconSet";
import { HostIconRegistrations } from "../HostIconRegistrations";
import { IconCatalog } from "../IconCatalog";

function iconSet(
    name: string,
    actors: Record<string, string>,
    workObjects: Record<string, string> = {},
): IconSet {
    return {
        name,
        actors: Dictionary.fromRecord(actors),
        workObjects: Dictionary.fromRecord(workObjects),
    };
}

describe("IconCatalog", () => {
    it("starts empty in a fresh client", () => {
        const catalog = new IconCatalog();

        expect(catalog.toDictionary().toRecord()).toEqual({});
        expect(catalog.artworkFor("Person")).toBeUndefined();
    });

    it("starts with the artwork the host registered when a session follows another", () => {
        const catalog = new IconCatalog(
            HostIconRegistrations.none().withArtwork("Boss", "<boss/>"),
        );

        expect(catalog.toDictionary().toRecord()).toEqual({ Boss: "<boss/>" });
        expect(catalog.artworkFor("Boss")).toBe("<boss/>");
    });

    it("holds the artwork a story document brought beside the host's, the actor's when both categories share a name", () => {
        const catalog = new IconCatalog();
        catalog.registerByHost("Kept", "<kept/>");

        catalog.receiveDocumentIconSet(
            iconSet(
                "document",
                { Boss: "<boss/>", Both: "<actor/>" },
                { Ticket: "<ticket/>", Both: "<work object/>" },
            ),
        );

        expect(catalog.toDictionary().toRecord()).toEqual({
            Kept: "<kept/>",
            Boss: "<boss/>",
            Both: "<actor/>",
            Ticket: "<ticket/>",
        });
    });

    it("shows the latest artwork of an icon name, whoever brought it, and moves it last", () => {
        const catalog = new IconCatalog();
        catalog.registerByHost("Boss", "<boss of host/>");
        catalog.registerByHost("Person", "<person/>");

        catalog.receiveDocumentIconSet(
            iconSet("document", { Boss: "<boss of document/>" }),
        );

        expect(catalog.artworkFor("Boss")).toBe("<boss of document/>");
        expect(catalog.toDictionary().keysArray()).toEqual(["Person", "Boss"]);

        catalog.registerByHost("Boss", "<boss of host again/>");

        expect(catalog.artworkFor("Boss")).toBe("<boss of host again/>");
    });

    it("holds the artwork of an icon set the host chose", () => {
        const catalog = new IconCatalog();

        catalog.chooseHostIconSet(
            iconSet("host", { Person: "<person/>" }, { Document: "<doc/>" }),
        );

        expect(catalog.toDictionary().toRecord()).toEqual({
            Person: "<person/>",
            Document: "<doc/>",
        });
    });

    it("hands out a copy, so changing it changes nothing in the catalog", () => {
        const catalog = new IconCatalog();
        catalog.registerByHost("Boss", "<boss/>");

        catalog.toDictionary().set("Leaked", "<leaked/>");

        expect(catalog.toDictionary().toRecord()).toEqual({ Boss: "<boss/>" });
    });

    describe("what a following session may draw on", () => {
        it("is what the host registered, never the artwork a story document brought", () => {
            const catalog = new IconCatalog();
            catalog.registerByHost("Kept", "<kept/>");
            catalog.receiveDocumentIconSet(
                iconSet("story A", { Boss: "<boss of story A/>" }),
            );

            const carried = catalog.hostRegistrations();

            expect(carried.artwork().toRecord()).toEqual({ Kept: "<kept/>" });
            expect(carried.artworkFor("Boss")).toBeUndefined();
        });

        it("keeps the host's artwork of a name whose artwork a story document replaced", () => {
            const catalog = new IconCatalog();
            catalog.registerByHost("Boss", "<boss of host/>");
            catalog.receiveDocumentIconSet(
                iconSet("story A", { Boss: "<boss of story A/>" }),
            );

            expect(catalog.hostRegistrations().artworkFor("Boss")).toBe(
                "<boss of host/>",
            );
        });

        it("carries the icon set the host chose, which no story document's icon set replaces", () => {
            const catalog = new IconCatalog(
                HostIconRegistrations.none().withChosenIconSet(
                    iconSet("defaults", { Person: "<person/>" }),
                ),
            );
            catalog.receiveDocumentIconSet(
                iconSet("story A", { Boss: "<boss/>" }),
            );

            const set = catalog.hostRegistrations().iconSetFor(undefined);

            expect(set.name).toBe("defaults");
            expect(set.actors.toRecord()).toEqual({ Person: "<person/>" });
        });

        it("carries the host's latest choice and later registrations", () => {
            const catalog = new IconCatalog();
            catalog.chooseHostIconSet(iconSet("loaded", { Clerk: "<clerk/>" }));
            catalog.registerByHost("Clerk", "<new clerk/>");

            const set = catalog.hostRegistrations().iconSetFor(undefined);

            expect(set.name).toBe("loaded");
            expect(set.actors.toRecord()).toEqual({ Clerk: "<new clerk/>" });
        });
    });
});
