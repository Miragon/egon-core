import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { aStory } from "../../../__tests__/builders/aStory";
import type { IconSetData } from "../../../iconSet/domain/IconTypes";
import { ElementType } from "../../../story/domain/elementTypes";

/**
 * Icon names are case-sensitive data (ADR ICO-1), so every identifier the
 * editor derives from one keeps two names apart (ADR ARC-12): the icon's CSS
 * class and its replace entry. Names that differ only in case, in a character
 * outside letters and digits, or that spell a built-in glyph's class each keep
 * their own artwork and entry.
 *
 * Browser tier (ADR TST-2): the story is imported onto the canvas, and only a
 * browser resolves the icon stylesheet into the mask a palette entry shows.
 */
describe("icons whose names derive alike (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    /** Each artwork names itself, so a mask shows whose artwork it is. */
    function artwork(name: string): string {
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ' +
            `data-artwork="${name}">` +
            '<circle cx="12" cy="12" r="10" fill="#333"/></svg>'
        );
    }

    const ACTOR_ICONS = [
        "Person",
        "Folder",
        "folder",
        "My.Icon",
        "My_Icon",
        "Big Folder",
        "tool-group",
    ] as const;

    const ICONS: IconSetData = {
        name: "derived alike",
        actors: Object.fromEntries(
            ACTOR_ICONS.map((name) => [name, artwork(name)]),
        ),
        workObjects: { Document: artwork("Document") },
    };

    async function boot(): Promise<TestDiagram> {
        diagram = await createTestDiagram({ initialIconSet: ICONS });
        const story = ACTOR_ICONS.reduce(
            (builder, name, index) =>
                builder.actor(`actor_${index}`, { icon: name }),
            aStory().workObject("work_object", { icon: "Document" }),
        ).toDocument(ICONS);
        await diagram.client.import(story);
        return diagram;
    }

    function shape(booted: TestDiagram, index: number): Shape {
        return booted.services
            .get<ElementRegistry>("elementRegistry")
            .get(`actor_${index}`) as Shape;
    }

    function maskOf(entry: Element | null): string {
        if (!entry) throw new Error("no such entry rendered");
        return getComputedStyle(entry, "::before").maskImage;
    }

    function artworkShownBy(entry: Element | null): string | undefined {
        const encoded = maskOf(entry).match(/base64,([^"')]+)/)?.[1];
        if (!encoded) return undefined;
        return atob(encoded).match(/data-artwork="([^"]*)"/)?.[1];
    }

    function entry(booted: TestDiagram, selector: string): Element | null {
        return booted.container.querySelector(selector);
    }

    function attributeValue(value: string): string {
        return CSS.escape(value);
    }

    it.each(ACTOR_ICONS.map((name, index) => [name, index] as const))(
        "draws the actor of %j with its own artwork",
        async (name, index) => {
            const booted = await boot();
            const gfx = booted.container.querySelector(
                `[data-element-id="${shape(booted, index).id}"]`,
            );

            expect(gfx?.innerHTML).toContain(`data-artwork="${name}"`);
        },
    );

    it.each(ACTOR_ICONS)(
        "shows the artwork of %j on its palette entry",
        async (name) => {
            const booted = await boot();

            expect(
                artworkShownBy(
                    entry(
                        booted,
                        `.djs-palette [data-action=${attributeValue(`domainStory-actor${name}`)}]`,
                    ),
                ),
            ).toBe(name);
        },
    );

    it.each(ACTOR_ICONS)(
        "shows the artwork of %j on its context pad entry",
        async (name) => {
            const booted = await boot();
            booted.services
                .get<ContextPad>("contextPad")
                .open(
                    booted.services
                        .get<ElementRegistry>("elementRegistry")
                        .get("work_object") as Shape,
                );

            expect(
                artworkShownBy(
                    entry(
                        booted,
                        `.djs-context-pad.open [data-action=${attributeValue(`append.actor${name}`)}]`,
                    ),
                ),
            ).toBe(name);
        },
    );

    it("keeps the group tool's own glyph next to an icon named tool-group", async () => {
        const booted = await boot();

        const groupTool = entry(
            booted,
            '.djs-palette [data-action="domainStory-group"]',
        );

        expect(artworkShownBy(groupTool)).toBeUndefined();
        expect(maskOf(groupTool)).toContain(
            '<rect width=\\"20\\" height=\\"12\\"',
        );
    });

    describe("replace menu", () => {
        function openReplaceMenu(booted: TestDiagram): void {
            booted.services
                .get<PopupMenu>("popupMenu")
                .open(shape(booted, 0), "ds-replace", { x: 0, y: 0 });
        }

        function replaceEntries(booted: TestDiagram): HTMLElement[] {
            return Array.from(
                booted.container.querySelectorAll<HTMLElement>(
                    ".djs-popup .entry",
                ),
            );
        }

        it("offers every other icon once", async () => {
            const booted = await boot();
            openReplaceMenu(booted);

            expect(
                replaceEntries(booted)
                    .map((rendered) => rendered.textContent?.trim())
                    .sort(),
            ).toEqual(
                ACTOR_ICONS.filter((name) => name !== "Person")
                    .map((name) => `Change to ${name}`)
                    .sort(),
            );
        });

        it("gives every entry an id without whitespace, so the menu can name it as active", async () => {
            const booted = await boot();
            openReplaceMenu(booted);

            expect(
                replaceEntries(booted).filter((rendered) =>
                    /\s/.test(rendered.id),
                ),
            ).toEqual([]);
        });

        it.each(ACTOR_ICONS.filter((name) => name !== "Person"))(
            "replaces the actor with %j through its own entry",
            async (name) => {
                const booted = await boot();
                openReplaceMenu(booted);

                const chosen = replaceEntries(booted).find(
                    (rendered) =>
                        rendered.textContent?.trim() === `Change to ${name}`,
                );
                chosen?.click();

                const replaced = booted.services
                    .get<ElementRegistry>("elementRegistry")
                    .filter(
                        (element) =>
                            element["type"] === `${ElementType.ACTOR}${name}`,
                    );
                expect(replaced).toHaveLength(2);
            },
        );
    });
});
