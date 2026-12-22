import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../__tests__/helpers/testIconSet";
import { decodeStoryLikeWps } from "../../../__tests__/helpers/wpsSvgDecoder";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { aStory } from "../../../__tests__/builders/aStory";

function commandStackOf(diagram: TestDiagram): CommandStack {
    return diagram.services.get<CommandStack>("commandStack");
}

/**
 * The outer group of `nestedGroupsStory()` encloses every other element and label, so it
 * alone spans the content: x -160..540, y -100..250. The export adds its
 * default padding of 20 on every side.
 */
const CONTENT_VIEWBOX = { x: -180, y: -120, width: 740, height: 390 };

function viewBoxOf(svg: string): {
    x: number;
    y: number;
    width: number;
    height: number;
} {
    const [x, y, width, height] = new DOMParser()
        .parseFromString(svg, "image/svg+xml")
        .documentElement.getAttribute("viewBox")!
        .split(" ")
        .map(Number);
    return { x, y, width, height };
}

function nestedGroupsStory(): DomainStoryDocument {
    const person = { icon: TEST_ICON_NAMES.person };
    const document = { icon: TEST_ICON_NAMES.document };
    return aStory()
        .titled("A & <DST> -- literal –– title")
        .described("Unicode äöü and </DST> stays data")
        .actor("actor_a", { ...person, label: "Alice", at: { x: -100, y: 0 } })
        .workObject("work_a", {
            ...document,
            label: "Invoice",
            at: { x: 100, y: 0 },
        })
        .actor("actor_b", { ...person, label: "Bob", at: { x: 300, y: 0 } })
        .workObject("work_b", {
            ...document,
            label: "Receipt",
            at: { x: 450, y: 0 },
        })
        .group(["actor_a", "work_a"], {
            id: "group_inner",
            label: "Inner",
            at: { x: -130, y: -50 },
            size: { width: 520, height: 230 },
        })
        .group(["group_inner"], {
            id: "group",
            label: "Boundary",
            at: { x: -160, y: -100 },
            size: { width: 700, height: 350 },
        })
        .annotation("annotation", {
            text: "Context",
            annotates: "actor_a",
            at: { x: -100, y: 140 },
            size: { width: 120, height: 45 },
        })
        .activity("actor_a", "work_a", {
            id: "step_1",
            label: "send",
            number: 1,
            multipleNumberAllowed: false,
        })
        .activity("work_a", "actor_b", {
            id: "downstream",
            label: "deliver",
            number: null,
            multipleNumberAllowed: false,
        })
        .activity("actor_b", "work_b", {
            id: "step_2",
            label: "receive",
            number: 2,
            multipleNumberAllowed: false,
        })
        .toDocument({
            name: "host-capabilities",
            actors: TEST_ICON_SET.actors,
            workObjects: TEST_ICON_SET.workObjects,
        });
}

async function hasNonWhitePixel(bytes: Uint8Array): Promise<boolean> {
    const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    bitmap.close();
    for (let index = 0; index < pixels.length; index += 4) {
        if (
            pixels[index + 3] > 0 &&
            (pixels[index] < 250 ||
                pixels[index + 1] < 250 ||
                pixels[index + 2] < 250)
        ) {
            return true;
        }
    }
    return false;
}

describe("remaining host capabilities", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    it("exports a standalone SVG and decodable PNG without changing the story", async () => {
        diagram = await createTestDiagram();
        const imported = nestedGroupsStory();
        diagram.client.import(imported);
        diagram.client.setViewport({ x: 100, y: 100, width: 300, height: 200 });
        const before = diagram.client.export();
        const viewport = diagram.client.getViewport();

        const plain = await diagram.client.exportSVG();
        expect(viewBoxOf(plain.svg)).toEqual(CONTENT_VIEWBOX);
        expect({ width: plain.width, height: plain.height }).toEqual({
            width: CONTENT_VIEWBOX.width,
            height: CONTENT_VIEWBOX.height,
        });

        const svg = await diagram.client.exportSVG({
            includeTitle: true,
            includeDescription: true,
        });
        // The heading is narrower than the story and sits above it; its height
        // depends on the font's metrics, so only its side of the box moves.
        const withHeading = viewBoxOf(svg.svg);
        expect(withHeading.x).toBe(CONTENT_VIEWBOX.x);
        expect(svg.width).toBe(CONTENT_VIEWBOX.width);
        expect(withHeading.y + svg.height).toBe(
            CONTENT_VIEWBOX.y + CONTENT_VIEWBOX.height,
        );
        expect(withHeading.y).toBeLessThan(CONTENT_VIEWBOX.y);
        expect(svg.svg).toContain("hiddenDomainStory");
        expect(svg.svg).not.toContain('class="viewport"');
        expect(
            new DOMParser().parseFromString(svg.svg, "image/svg+xml")
                .documentElement.localName,
        ).toBe("svg");
        expect(decodeStoryLikeWps(svg.svg)).toEqual(before);

        const png = await diagram.client.exportPNG({ scale: 1.5 });
        expect([...png.bytes.slice(0, 8)]).toEqual([
            137, 80, 78, 71, 13, 10, 26, 10,
        ]);
        expect(await hasNonWhitePixel(png.bytes)).toBe(true);
        // No heading by default: the content box at scale 1.5.
        expect({ width: png.width, height: png.height }).toEqual({
            width: 1110,
            height: 585,
        });
        expect(diagram.client.export()).toEqual(before);
        expect(diagram.client.getViewport()).toEqual(viewport);
    });

    it("cancels PNG work explicitly, on replacement, and on destruction", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(nestedGroupsStory());

        const explicit = new AbortController();
        const explicitlyCancelled = diagram.client.exportPNG({
            signal: explicit.signal,
        });
        explicit.abort();
        await expect(explicitlyCancelled).rejects.toMatchObject({
            name: "AbortError",
        });

        const replaced = diagram.client.exportPNG();
        diagram.client.import(nestedGroupsStory());
        await expect(replaced).rejects.toMatchObject({ name: "AbortError" });

        const failedImportSurvivor = diagram.client.exportPNG();
        expect(() =>
            diagram!.client.import({} as DomainStoryDocument),
        ).toThrow();
        await expect(failedImportSurvivor).resolves.toMatchObject({
            width: expect.any(Number),
            height: expect.any(Number),
        });

        const destroyed = diagram.client.exportPNG();
        diagram.client.destroy();
        await expect(destroyed).rejects.toMatchObject({ name: "AbortError" });
    });

    it("renames simultaneously as one undoable action and publishes snapshots", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(nestedGroupsStory());
        const changed = vi.fn();
        diagram.client.on("labels.changed", changed);

        expect(
            diagram.client.getLabelDictionary().activities.map((x) => x.label),
        ).toEqual(["deliver", "receive", "send"]);
        expect(
            diagram.client.renameLabels([
                {
                    category: "activity",
                    originalLabel: "send",
                    label: "receive",
                },
                {
                    category: "activity",
                    originalLabel: "receive",
                    label: "send",
                },
                { category: "workObject", originalLabel: "Invoice", label: "" },
            ]),
        ).toEqual(["work_a", "step_1", "step_2"]);
        expect(changed).toHaveBeenCalledTimes(1);

        const names = Object.fromEntries(
            (diagram.client.export().domainStory.businessObjects as any[]).map(
                (x) => [x.id, x.name],
            ),
        );
        expect(names).toMatchObject({
            work_a: "",
            step_1: "receive",
            step_2: "send",
        });

        commandStackOf(diagram).undo();
        expect(changed).toHaveBeenCalledTimes(2);
        expect(
            diagram.client.getLabelDictionary().activities.map((x) => x.label),
        ).toEqual(["deliver", "receive", "send"]);
    });

    it("hands out a work-object icon whose color with a # still loads as an image in that color", async () => {
        diagram = await createTestDiagram({ initialIconSet: TEST_ICON_SET });
        diagram.client.addIcon(
            "workObject",
            "Alarm",
            '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000"/></svg>',
        );
        diagram.client.import(
            aStory()
                .workObject("work_alarm", {
                    icon: "Alarm",
                    label: "Alarm",
                    at: { x: 100, y: 100 },
                })
                .toDocument({}),
        );
        const [entry] = diagram.client.getLabelDictionary().workObjects;

        const image = new Image();
        image.src = entry!.icon!;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 10;
        canvas.height = 10;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);

        expect([...context.getImageData(5, 5, 1, 1).data]).toEqual([
            255, 0, 0, 255,
        ]);
    });

    it("exposes exact icon ordering and cumulative timer-free replay", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(nestedGroupsStory());

        const config = diagram.client.getIconConfiguration();
        const reversed = [...config.selected.actor].reverse();
        diagram.client.setIconOrder("actor", reversed);
        expect(diagram.client.getIconConfiguration()).toMatchObject({
            name: "host-capabilities",
            selected: { actor: reversed },
            used: {
                actor: [TEST_ICON_NAMES.person],
                workObject: [TEST_ICON_NAMES.document],
            },
        });
        expect(() =>
            diagram!.client.setIconOrder("actor", [reversed[0]]),
        ).toThrow(/exact permutation/);
        diagram.client.renameLabels([
            { category: "activity", originalLabel: "send", label: "sent" },
        ]);

        const replayChanged = vi.fn();
        diagram.client.on("replay.changed", replayChanged);
        expect(diagram.client.startReplay()).toMatchObject({
            active: true,
            stepIndex: 0,
            stepCount: 2,
            sequenceNumber: 1,
            hasGroups: true,
            showGroups: false,
        });
        expect(
            diagram.container.querySelector('[data-element-id="work_b"]')
                ?.classList,
        ).toContain("egon-replay-hidden");
        expect(
            diagram.container.querySelector('[data-element-id="annotation"]')
                ?.classList,
        ).not.toContain("egon-replay-hidden");

        expect(diagram.client.nextReplayStep()).toMatchObject({
            stepIndex: 1,
            sequenceNumber: 2,
        });
        expect(diagram.client.nextReplayStep().stepIndex).toBe(1);
        expect(diagram.client.setReplayShowGroups(true).showGroups).toBe(true);
        expect(
            diagram.container.querySelector('[data-element-id="group"]')
                ?.classList,
        ).not.toContain("egon-replay-hidden");

        commandStackOf(diagram).undo();
        expect(diagram.client.getReplayState().active).toBe(false);
        expect(replayChanged).toHaveBeenCalled();
    });

    it("publishes labels and stops replay only after a successful replacement", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(nestedGroupsStory());
        const labelsChanged = vi.fn();
        diagram.client.on("labels.changed", labelsChanged);

        diagram.client.import(nestedGroupsStory());
        expect(labelsChanged).toHaveBeenCalledTimes(1);
        diagram.client.startReplay();

        expect(() =>
            diagram!.client.import({} as DomainStoryDocument),
        ).toThrow();
        expect(diagram.client.getReplayState().active).toBe(true);
        expect(labelsChanged).toHaveBeenCalledTimes(1);

        diagram.client.import(nestedGroupsStory());
        expect(diagram.client.getReplayState().active).toBe(false);
        expect(labelsChanged).toHaveBeenCalledTimes(2);
    });

    it("keeps replay markers scoped when clients reuse element ids", async () => {
        diagram = await createTestDiagram();
        const second = await createTestDiagram();
        try {
            diagram.client.import(nestedGroupsStory());
            second.client.import(nestedGroupsStory());

            diagram.client.startReplay();

            expect(
                diagram.container.querySelector('[data-element-id="work_b"]')
                    ?.classList,
            ).toContain("egon-replay-hidden");
            expect(
                second.container.querySelector('[data-element-id="work_b"]')
                    ?.classList,
            ).not.toContain("egon-replay-hidden");
        } finally {
            second.cleanup();
        }
    });
});
