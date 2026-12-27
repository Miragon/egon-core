import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { createTestDiagram, type TestDiagram } from "../createTestDiagram";
import { renameReport, storyWithReport } from "../hostStoryChange";
import { TEST_ICON_SET } from "../testIconSet";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../story/domain/elementTypes";

/**
 * The harness every public-API browser spec relies on to reach services and
 * to observe host events without sleeping.
 *
 * Browser tier (ADR TST-2): it boots a real `EgonClient`, whose canvas needs
 * `createSVGTransform` and a real `getBBox`.
 */

function storyWithGroup(id: string, x = -400): DomainStoryDocument {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [
                {
                    id,
                    type: ElementType.GROUP,
                    name: "Scope",
                    x,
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
 * Fails materialization at `shapeId`, so an import throws only after its
 * candidate session exists.
 */
function failingMaterialization(shapeId: string): ModuleDeclaration {
    function failOnShape(eventBus: EventBus): void {
        eventBus.on("shape.added", (event: { element: Shape }) => {
            if (event.element.id === shapeId) {
                throw new Error(`injected failure at ${shapeId}`);
            }
        });
    }
    failOnShape.$inject = ["eventBus"];
    return { __init__: [failOnShape] };
}

describe("createTestDiagram (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    describe("services", () => {
        it("resolves a service of the live editor session", async () => {
            diagram = await createTestDiagram();
            diagram.client.import(storyWithGroup("group_first"));

            const registry =
                diagram.services.get<ElementRegistry>("elementRegistry");

            expect(registry.get("group_first")).toBeDefined();
        });

        it("resolves in the live editor session, which an import applies the story to in place", async () => {
            diagram = await createTestDiagram();
            diagram.client.import(storyWithGroup("group_first"));
            const before = diagram.services.get<CommandStack>("commandStack");

            diagram.client.import(storyWithGroup("group_second"));
            const registry =
                diagram.services.get<ElementRegistry>("elementRegistry");

            expect(diagram.services.get("commandStack")).toBe(before);
            expect(registry.get("group_second")).toBeDefined();
            expect(registry.get("group_first")).toBeUndefined();
        });

        it("ignores the throwaway session a visual export renders into", async () => {
            diagram = await createTestDiagram();
            diagram.client.import(storyWithGroup("group_first"));
            const live = diagram.services.get<CommandStack>("commandStack");

            await diagram.client.exportSVG();

            expect(diagram.services.get("commandStack")).toBe(live);
        });

        it("ignores the throwaway session of a visual export still rasterizing", async () => {
            diagram = await createTestDiagram();
            diagram.client.import(storyWithGroup("group_first"));
            const live = diagram.services.get<CommandStack>("commandStack");

            const png = diagram.client.exportPNG();
            const duringExport = diagram.services.get("commandStack");
            await png;

            expect(duringExport).toBe(live);
        });

        it("ignores the candidate session of an import that fails while materializing", async () => {
            diagram = await createTestDiagram({}, [
                failingMaterialization("group_broken"),
            ]);
            diagram.client.import(storyWithGroup("group_first"));
            const live = diagram.services.get<CommandStack>("commandStack");

            expect(() =>
                diagram!.client.import(storyWithGroup("group_broken")),
            ).toThrow(/injected failure at group_broken/);

            expect(diagram.services.get("commandStack")).toBe(live);
        });

        it("refuses to resolve once the client is destroyed", async () => {
            diagram = await createTestDiagram();
            diagram.client.destroy();

            expect(() => diagram!.services.get("commandStack")).toThrow(
                /no live editor session/,
            );
        });
    });

    describe("events", () => {
        it("next() resolves with the payload of the next emission", async () => {
            diagram = await createTestDiagram();
            const target = { x: 10, y: 20, width: 400, height: 300 };
            const viewport = diagram.events.next("viewport.changed");

            diagram.client.setViewport(target);

            expect(await viewport).toEqual(target);
        });

        it("flush() delivers every debounced host callback armed before it", async () => {
            diagram = await createTestDiagram();
            diagram.client.import(storyWithReport());
            const storyChanged = vi.fn();
            const iconsChanged = vi.fn();
            diagram.client.on("story.changed", storyChanged);
            diagram.client.on("icons.changed", iconsChanged);

            renameReport(diagram.client);
            diagram.client.loadIcons(TEST_ICON_SET);
            await diagram.events.flush();

            expect(storyChanged).toHaveBeenCalledTimes(1);
            expect(iconsChanged).toHaveBeenCalledTimes(1);
        });

        it("none() passes when the action emits nothing", async () => {
            diagram = await createTestDiagram();
            const current = diagram;

            await expect(
                current.events.none("story.changed", () =>
                    current.client.setViewport({
                        x: 0,
                        y: 0,
                        width: 400,
                        height: 300,
                    }),
                ),
            ).resolves.toBeUndefined();
        });

        it("none() fails when the action emits the event after a debounce", async () => {
            diagram = await createTestDiagram();
            const current = diagram;
            current.client.import(storyWithReport());

            await expect(
                current.events.none("story.changed", () =>
                    renameReport(current.client),
                ),
            ).rejects.toThrow(/story\.changed/);
        });
    });
});
