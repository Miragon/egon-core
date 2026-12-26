import "../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type { Element } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../__tests__/helpers/storyBuilder";

/**
 * The glyphs of the palette and the context pad that the core brings itself:
 * each is drawn from its own SVG mask, at one size, in one color, and takes
 * the hover color of the palette (ADR REL-1).
 *
 * Browser tier (ADR TST-2): the entries belong to elements on a real canvas,
 * and only a browser resolves the stylesheet and decodes the masks.
 */

const PALETTE = ".djs-palette .entry";
const OPEN_PAD = ".djs-context-pad.open .entry";
/** An icon of the icon set brings its own artwork. */
const ICON_OF_THE_SET = '[class*="egon-icon-"]';

const DARK = "rgb(34, 36, 42)";

interface Glyph {
    readonly action: string;
    readonly entry: HTMLElement;
    readonly before: CSSStyleDeclaration;
}

describe("the core's own glyphs (browser)", () => {
    let modeler: TestModeler;

    afterEach(async () => {
        await userEvent.cleanup();
        modeler.cleanup();
    });

    function glyphs(entries: string): Glyph[] {
        return [...modeler.container.querySelectorAll<HTMLElement>(entries)]
            .filter((entry) => !entry.matches(ICON_OF_THE_SET))
            .map((entry) => ({
                action: entry.dataset["action"]!,
                entry,
                before: getComputedStyle(entry, "::before"),
            }));
    }

    async function openPad(target: Element | Element[]): Promise<Glyph[]> {
        const contextPad = modeler.get<ContextPad>("contextPad");
        contextPad.open(target, true);
        await expect.poll(() => glyphs(OPEN_PAD).length).toBeGreaterThan(0);
        return glyphs(OPEN_PAD);
    }

    /** The size the mask decodes to; it rejects when the mask is no image. */
    async function drawn(glyph: Glyph): Promise<[string, number]> {
        const url = /^url\("([^]*)"\)$/.exec(glyph.before.maskImage)?.[1];
        expect(url, `${glyph.action} has no mask`).toBeDefined();
        const image = new Image();
        image.src = url!.replaceAll('\\"', '"');
        await image.decode();
        return [glyph.action, image.naturalWidth];
    }

    /** Every glyph the pads of all element types show, by action. */
    async function padGlyphs(
        check: (glyphs: Glyph[]) => Promise<void> | void,
    ): Promise<string[]> {
        const actor = addActor(modeler, { point: { x: 200, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 500, y: 100 },
        });
        const targets = [
            actor,
            workObject,
            connect(modeler, actor, workObject)!,
            addGroup(modeler, { point: { x: 300, y: 400 } }),
            addAnnotation(modeler, { point: { x: 600, y: 400 } }),
        ];
        const actions = new Set<string>();
        for (const target of targets) {
            const shown = await openPad(target);
            await check(shown);
            shown.forEach(({ action }) => actions.add(action));
        }
        return [...actions].sort();
    }

    it("draws every tool of the palette and every action of the context pads from a mask that decodes", async () => {
        modeler = createTestModeler();
        const palette = glyphs(PALETTE);
        expect(palette.map(({ action }) => action)).toEqual([
            "domainStory-group",
            "lasso-tool",
            "space-tool",
        ]);
        await Promise.all(palette.map(drawn));

        const actions = await padGlyphs(async (shown) => {
            await Promise.all(shown.map(drawn));
        });

        expect(actions).toEqual([
            "append.text-annotation",
            "changeDirection",
            "colorChange",
            "connect",
            "delete",
            "deleteGroup",
            "replace",
        ]);
    });

    it("gives each action a picture of its own", async () => {
        modeler = createTestModeler();
        const pictures = new Map<string, string>();
        const record = (shown: Glyph[]): void =>
            shown.forEach(({ action, before }) =>
                pictures.set(action, before.maskImage),
            );
        record(glyphs(PALETTE));
        await padGlyphs(record);

        expect(pictures.get("deleteGroup")).toBe(pictures.get("delete"));
        pictures.delete("deleteGroup");
        expect(new Set(pictures.values()).size).toBe(pictures.size);
    });

    it("shows them at 30 px in the palette and 22 px in the context pad, whatever the page's font size and color", async () => {
        modeler = createTestModeler();
        modeler.container.style.fontSize = "11px";
        modeler.container.style.color = "white";
        const looks = (shown: Glyph[]): string[] => [
            ...new Set(
                shown.map(
                    ({ before }) =>
                        `${before.width} ${before.height} ${before.backgroundColor}`,
                ),
            ),
        ];

        // diagram-js's own text color, which no page color reaches.
        expect(looks(glyphs(PALETTE))).toEqual(["30px 30px rgb(34, 36, 42)"]);
        await padGlyphs((shown) => {
            expect(looks(shown)).toEqual([`22px 22px ${DARK}`]);
        });
    });

    it("highlights a tool of the palette under the pointer", async () => {
        modeler = createTestModeler();
        const lasso = glyphs(PALETTE).find(
            ({ action }) => action === "lasso-tool",
        )!;
        const before = lasso.before.backgroundColor;

        await userEvent.hover(lasso.entry);

        // diagram-js's `--bio-primary`, hsl(205, 100%, 40%).
        await expect
            .poll(() => lasso.before.backgroundColor)
            .toBe("rgb(0, 119, 204)");
        expect(before).not.toBe("rgb(0, 119, 204)");
    });
});
