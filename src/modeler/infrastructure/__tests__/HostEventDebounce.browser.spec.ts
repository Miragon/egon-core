import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { TEST_ICON_SET } from "../../../__tests__/helpers/testIconSet";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../../shared/infrastructure/debounce";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../../story/domain/elementTypes";

/**
 * The window both adapters debounce host callbacks by is an internal didi
 * config value, not part of `EgonClientConfig`; the browser harness sets it to
 * zero so specs need no sleeps.
 *
 * Browser tier (ADR TST-2): it boots the real adapters through
 * `EgonClient.create()`, whose canvas needs `createSVGTransform` and a real
 * `getBBox`.
 */

function debounceWindow(debounceMs: number): ModuleDeclaration {
    return { [HOST_EVENT_DEBOUNCE_CONFIG]: ["value", { debounceMs }] };
}

/** Far enough from the origin that `alignToOrigin()` runs exactly one command. */
function storyAwayFromOrigin(): DomainStoryDocument {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [
                {
                    id: "group_far",
                    type: ElementTypes.GROUP,
                    name: "far",
                    x: -400,
                    y: -300,
                    width: 300,
                    height: 200,
                },
            ],
            title: "",
            description: "",
            version: "4.0.0",
        },
    };
}

/**
 * A zero-delay timer queued from the same task runs after every zero-delay
 * timer queued before it (HTML timer ordering), so this proves delivery
 * without a fixed sleep.
 */
function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("host event debounce window (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    describe("with a window of zero", () => {
        it("delivers story.changed in the next task", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            diagram.client.import(storyAwayFromOrigin());
            const storyChanged = vi.fn();
            diagram.client.on("story.changed", storyChanged);

            diagram.client.alignToOrigin();
            expect(storyChanged).not.toHaveBeenCalled();
            await nextTask();

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("delivers viewport.changed in the next task", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            const viewportChanged = vi.fn();
            diagram.client.on("viewport.changed", viewportChanged);

            diagram.client.setViewport({ x: 0, y: 0, width: 400, height: 300 });
            await nextTask();

            expect(viewportChanged).toHaveBeenCalledTimes(1);
        });

        it("delivers icons.changed in the next task", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            const iconsChanged = vi.fn();
            diagram.client.on("icons.changed", iconsChanged);

            diagram.client.loadIcons(TEST_ICON_SET);
            await nextTask();

            expect(iconsChanged).toHaveBeenCalledTimes(1);
        });

        it("keeps the window across an import, which replaces the editor session", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            diagram.client.import(storyAwayFromOrigin());
            diagram.client.import(storyAwayFromOrigin());
            const storyChanged = vi.fn();
            diagram.client.on("story.changed", storyChanged);

            diagram.client.alignToOrigin();
            await nextTask();

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });
    });

    it("holds every host callback back for a configured window", async () => {
        diagram = await createTestDiagram({}, [debounceWindow(60_000)]);
        diagram.client.import(storyAwayFromOrigin());
        const storyChanged = vi.fn();
        const viewportChanged = vi.fn();
        const iconsChanged = vi.fn();
        diagram.client.on("story.changed", storyChanged);
        diagram.client.on("viewport.changed", viewportChanged);
        diagram.client.on("icons.changed", iconsChanged);

        diagram.client.alignToOrigin();
        diagram.client.setViewport({ x: 0, y: 0, width: 400, height: 300 });
        diagram.client.loadIcons(TEST_ICON_SET);
        await nextTask();

        expect(storyChanged).not.toHaveBeenCalled();
        expect(viewportChanged).not.toHaveBeenCalled();
        expect(iconsChanged).not.toHaveBeenCalled();
    });
});
