import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { TEST_ICON_SET } from "../../../__tests__/helpers/testIconSet";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../../shared/infrastructure/debounce";
import { EgonClient } from "../../service/EgonClient";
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
            await diagram.events.flush();

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("delivers viewport.changed in the next task", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            const viewportChanged = vi.fn();
            diagram.client.on("viewport.changed", viewportChanged);

            diagram.client.setViewport({ x: 0, y: 0, width: 400, height: 300 });
            await diagram.events.flush();

            expect(viewportChanged).toHaveBeenCalledTimes(1);
        });

        it("delivers icons.changed in the next task", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            const iconsChanged = vi.fn();
            diagram.client.on("icons.changed", iconsChanged);

            diagram.client.loadIcons(TEST_ICON_SET);
            await diagram.events.flush();

            expect(iconsChanged).toHaveBeenCalledTimes(1);
        });

        it("keeps the window across an import, which replaces the editor session", async () => {
            diagram = await createTestDiagram({}, [debounceWindow(0)]);
            diagram.client.import(storyAwayFromOrigin());
            diagram.client.import(storyAwayFromOrigin());
            const storyChanged = vi.fn();
            diagram.client.on("story.changed", storyChanged);

            diagram.client.alignToOrigin();
            await diagram.events.flush();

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
        await diagram.events.flush();

        expect(storyChanged).not.toHaveBeenCalled();
        expect(viewportChanged).not.toHaveBeenCalled();
        expect(iconsChanged).not.toHaveBeenCalled();
    });

    describe("without the internal value, as a host boots", () => {
        let client: EgonClient | undefined;
        let container: HTMLElement | undefined;

        afterEach(() => {
            client?.destroy();
            container?.remove();
            client = undefined;
            container = undefined;
        });

        // `createTestDiagram()` always sets the window, so only a direct boot
        // reaches the default a host gets.
        it("holds host callbacks past the next task, then delivers each once", async () => {
            container = document.createElement("div");
            container.style.width = "800px";
            container.style.height = "600px";
            document.body.appendChild(container);
            client = await EgonClient.create({ container });
            client.import(storyAwayFromOrigin());
            const storyChanged = vi.fn();
            const viewportChanged = vi.fn();
            const iconsChanged = vi.fn();
            client.on("story.changed", storyChanged);
            client.on("viewport.changed", viewportChanged);
            client.on("icons.changed", iconsChanged);

            client.alignToOrigin();
            client.setViewport({ x: 0, y: 0, width: 400, height: 300 });
            client.loadIcons(TEST_ICON_SET);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(storyChanged).not.toHaveBeenCalled();
            expect(viewportChanged).not.toHaveBeenCalled();
            expect(iconsChanged).not.toHaveBeenCalled();
            await vi.waitFor(() => {
                expect(storyChanged).toHaveBeenCalledTimes(1);
                expect(viewportChanged).toHaveBeenCalledTimes(1);
                expect(iconsChanged).toHaveBeenCalledTimes(1);
            });
        });
    });
});
