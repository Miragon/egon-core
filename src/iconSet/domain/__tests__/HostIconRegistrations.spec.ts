import { describe, expect, it } from "vitest";

import { Dictionary } from "../../../story/domain/dictionary";
import type { IconSet } from "../../../story/domain/iconSet";
import { HostIconRegistrations } from "../HostIconRegistrations";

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

function plain(set: IconSet) {
    return {
        name: set.name,
        actors: set.actors.toRecord(),
        workObjects: set.workObjects.toRecord(),
    };
}

describe("HostIconRegistrations", () => {
    describe("artwork the host registered", () => {
        it("is empty before the host registers anything", () => {
            const none = HostIconRegistrations.none();

            expect(none.artwork().toRecord()).toEqual({});
            expect(none.artworkFor("Person")).toBeUndefined();
        });

        it("keeps every icon of a chosen icon set, the actor's artwork when both categories share a name", () => {
            const registrations =
                HostIconRegistrations.none().withChosenIconSet(
                    iconSet(
                        "host",
                        { Person: "<person/>", Both: "<actor/>" },
                        { Document: "<document/>", Both: "<work object/>" },
                    ),
                );

            expect(registrations.artwork().toRecord()).toEqual({
                Person: "<person/>",
                Both: "<actor/>",
                Document: "<document/>",
            });
        });

        it("keeps artwork of an earlier choice that a later choice lacks", () => {
            const registrations = HostIconRegistrations.none()
                .withChosenIconSet(iconSet("first", { Kept: "<kept/>" }))
                .withChosenIconSet(iconSet("second", { Person: "<person/>" }));

            expect(registrations.artwork().toRecord()).toEqual({
                Kept: "<kept/>",
                Person: "<person/>",
            });
        });

        it("replaces the artwork of an icon name that is registered again, and moves it last", () => {
            const registrations = HostIconRegistrations.none()
                .withArtwork("Boss", "<old boss/>")
                .withArtwork("Person", "<person/>")
                .withArtwork("Boss", "<new boss/>");

            expect(registrations.artwork().toRecord()).toEqual({
                Person: "<person/>",
                Boss: "<new boss/>",
            });
            expect(Object.keys(registrations.artwork().toRecord())).toEqual([
                "Person",
                "Boss",
            ]);
            expect(registrations.artworkFor("Boss")).toBe("<new boss/>");
        });

        it("is a value: registering returns new registrations and leaves the old ones as they were", () => {
            const before = HostIconRegistrations.none().withArtwork(
                "Boss",
                "<boss/>",
            );

            before.withArtwork("Boss", "<other/>");
            before.withChosenIconSet(iconSet("host", { Person: "<person/>" }));

            expect(before.artwork().toRecord()).toEqual({ Boss: "<boss/>" });
            expect(before.iconSetFor(undefined).name).toBe("");
        });

        it("hands out copies, so changing one changes nothing registered", () => {
            const registrations =
                HostIconRegistrations.none().withChosenIconSet(
                    iconSet("host", { Person: "<person/>" }),
                );

            registrations.artwork().set("Leaked", "<leaked/>");
            registrations.iconSetFor(undefined).actors.set("Leaked", "<x/>");

            expect(registrations.artwork().toRecord()).toEqual({
                Person: "<person/>",
            });
            expect(plain(registrations.iconSetFor(undefined)).actors).toEqual({
                Person: "<person/>",
            });
        });

        it("copies a chosen icon set, so the caller changing it later changes nothing registered", () => {
            const chosen = iconSet("host", { Person: "<person/>" });
            const registrations =
                HostIconRegistrations.none().withChosenIconSet(chosen);

            chosen.actors.set("Leaked", "<leaked/>");

            expect(plain(registrations.iconSetFor(undefined)).actors).toEqual({
                Person: "<person/>",
            });
            expect(registrations.artworkFor("Leaked")).toBeUndefined();
        });
    });

    describe("the icon set a story document gets", () => {
        it("is the document's own icon set when it has one", () => {
            const registrations =
                HostIconRegistrations.none().withChosenIconSet(
                    iconSet("host", { Person: "<person/>" }),
                );

            const set = registrations.iconSetFor(
                iconSet("document", { Boss: "<boss/>" }),
            );

            expect(plain(set)).toEqual({
                name: "document",
                actors: { Boss: "<boss/>" },
                workObjects: {},
            });
        });

        it("is the icon set the host chose last when the document has none", () => {
            const registrations = HostIconRegistrations.none()
                .withChosenIconSet(iconSet("defaults", { Person: "<person/>" }))
                .withChosenIconSet(
                    iconSet(
                        "loaded",
                        { Boss: "<boss/>", Clerk: "<clerk/>" },
                        { Document: "<document/>" },
                    ),
                );

            expect(plain(registrations.iconSetFor(undefined))).toEqual({
                name: "loaded",
                actors: { Boss: "<boss/>", Clerk: "<clerk/>" },
                workObjects: { Document: "<document/>" },
            });
            expect(
                registrations.iconSetFor(undefined).actors.keysArray(),
            ).toEqual(["Boss", "Clerk"]);
        });

        it("keeps the name the host chose before when the host's later choice gives none", () => {
            const registrations = HostIconRegistrations.none()
                .withChosenIconSet(iconSet("defaults", { Person: "<person/>" }))
                .withChosenIconSet({
                    actors: Dictionary.fromRecord({ Boss: "<boss/>" }),
                    workObjects: new Dictionary<string>(),
                });

            expect(plain(registrations.iconSetFor(undefined))).toEqual({
                name: "defaults",
                actors: { Boss: "<boss/>" },
                workObjects: {},
            });
        });

        it("is unnamed when the host's only choice gives no name", () => {
            const registrations =
                HostIconRegistrations.none().withChosenIconSet({
                    actors: Dictionary.fromRecord({ Boss: "<boss/>" }),
                    workObjects: new Dictionary<string>(),
                });

            expect(registrations.iconSetFor(undefined).name).toBe("");
        });

        it("is an empty, unnamed icon set when the document has none and the host chose none", () => {
            const registrations = HostIconRegistrations.none().withArtwork(
                "Boss",
                "<boss/>",
            );

            expect(plain(registrations.iconSetFor(undefined))).toEqual({
                name: "",
                actors: {},
                workObjects: {},
            });
        });

        it("shows artwork the host registered later under a name of the chosen icon set, in both categories, without adding names", () => {
            const registrations = HostIconRegistrations.none()
                .withChosenIconSet(
                    iconSet(
                        "host",
                        { Shared: "<old/>", Person: "<person/>" },
                        { Shared: "<old work object/>" },
                    ),
                )
                .withArtwork("Shared", "<new/>")
                .withArtwork("Extra", "<extra/>");

            expect(plain(registrations.iconSetFor(undefined))).toEqual({
                name: "host",
                actors: { Shared: "<new/>", Person: "<person/>" },
                workObjects: { Shared: "<new/>" },
            });
            expect(
                registrations.iconSetFor(undefined).actors.keysArray(),
            ).toEqual(["Shared", "Person"]);
        });
    });

    describe("the icon names a story document's references may resolve to", () => {
        it("are the names the host registered and the names of the document's own icon set", () => {
            const registrations = HostIconRegistrations.none()
                .withArtwork("Boss", "<boss/>")
                .withChosenIconSet(iconSet("host", { Person: "<person/>" }));

            const names = registrations.resolvableIconNames(
                iconSet("document", { Clerk: "<c/>" }, { Ticket: "<t/>" }),
            );

            expect([...names].sort()).toEqual([
                "Boss",
                "Clerk",
                "Person",
                "Ticket",
            ]);
        });

        it("are the names the host registered when the document has no icon set", () => {
            const registrations =
                HostIconRegistrations.none().withChosenIconSet(
                    iconSet(
                        "host",
                        { Person: "<person/>" },
                        { Document: "<d/>" },
                    ),
                );

            expect([...registrations.resolvableIconNames(undefined)]).toEqual([
                "Person",
                "Document",
            ]);
        });
    });

    describe("transforming the artwork", () => {
        it("applies to the registered artwork and to the chosen icon set", () => {
            const registrations = HostIconRegistrations.none()
                .withArtwork("Boss", "<boss/>")
                .withChosenIconSet(
                    iconSet("host", { Person: "<p/>" }, { Document: "<d/>" }),
                );

            const transformed = registrations.mapArtwork(
                (artwork) => `clean:${artwork}`,
            );

            expect(transformed.artwork().toRecord()).toEqual({
                Boss: "clean:<boss/>",
                Person: "clean:<p/>",
                Document: "clean:<d/>",
            });
            expect(plain(transformed.iconSetFor(undefined))).toEqual({
                name: "host",
                actors: { Person: "clean:<p/>" },
                workObjects: { Document: "clean:<d/>" },
            });
            expect(registrations.artworkFor("Boss")).toBe("<boss/>");
        });

        it("keeps having no chosen icon set", () => {
            const transformed = HostIconRegistrations.none()
                .withArtwork("Boss", "<boss/>")
                .mapArtwork((artwork) => `clean:${artwork}`);

            expect(plain(transformed.iconSetFor(undefined))).toEqual({
                name: "",
                actors: {},
                workObjects: {},
            });
        });
    });
});
