import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    clientPointOf,
    pressOn,
    type ClientPoint,
    type HeldPointer,
} from "../../../__tests__/helpers/pointer";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";

/**
 * What an `EgonClient` host sees when a story is imported while the user
 * holds a gesture: the import ends the gesture, so its release changes
 * nothing, and an import whose rehearsal is rejected leaves it running.
 * Browser tier (ADR TST-2): the gesture runs on diagram-js's own pointer
 * handling over a canvas the import draws.
 */

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

function story(title: string): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor("actor_alice", { label: "Alice", at: { x: 200, y: 200 } })
        .workObject("work_invoice", {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .toDocument({});
}

interface GestureEnd {
    /** Whether an import candidate still waited off-screen at the cancel. */
    readonly candidateStaged: boolean;
}

/** Records, in every editor session, when Dragging cancels a drag. */
function gestureEndProbe(): { module: ModuleDeclaration; ends: GestureEnd[] } {
    const ends: GestureEnd[] = [];
    function recordGestureEnds(eventBus: EventBus): void {
        eventBus.on("drag.canceled", () => {
            ends.push({
                candidateStaged:
                    document.querySelector(
                        "[data-egon-import-candidate] .djs-container",
                    ) !== null,
            });
        });
    }
    recordGestureEnds.$inject = ["eventBus"];
    return { module: { __init__: [recordGestureEnds] }, ends };
}

const REJECTED_ELEMENT_ID = "actor_rejected";

/**
 * Makes drawing the element with this id throw in every editor session, so
 * an import that brings it is rejected while its candidate is drawn.
 */
function failingDrawOf(elementId: string): ModuleDeclaration {
    function failDrawing(eventBus: EventBus): void {
        eventBus.on("shape.added", (event: { element: Shape }) => {
            if (event.element.id === elementId) {
                throw new Error(`injected draw failure at ${elementId}`);
            }
        });
    }
    failDrawing.$inject = ["eventBus"];
    return { __init__: [failDrawing] };
}

/** Errors that escape diagram-js's DOM handlers reach the window, not the spec. */
function recordWindowErrors(): { errors: unknown[]; stop: () => void } {
    const errors: unknown[] = [];
    const record = (event: ErrorEvent) => errors.push(event.error);
    window.addEventListener("error", record);
    return {
        errors,
        stop: () => window.removeEventListener("error", record),
    };
}

describe("an import while the user holds a gesture", () => {
    let diagram: TestDiagram | undefined;
    let windowErrors: ReturnType<typeof recordWindowErrors> | undefined;

    afterEach(() => {
        windowErrors?.stop();
        diagram?.cleanup();
        diagram = undefined;
        windowErrors = undefined;
    });

    async function holdAMoveOfAlice(
        additionalModules: ModuleDeclaration[] = [],
    ): Promise<{ pointer: HeldPointer; actor: () => Shape }> {
        diagram = await createTestDiagram({}, additionalModules);
        diagram.client.import(story("before"));
        await diagram.events.flush();
        const services = diagram.services;
        const actor = () =>
            services
                .get<ElementRegistry>("elementRegistry")
                .get("actor_alice") as Shape;
        const canvas = services.get<Canvas>("canvas");
        const at: ClientPoint = clientPointOf(canvas, { x: 200, y: 200 });
        const hit = services
            .get<ElementRegistry>("elementRegistry")
            .getGraphics(actor())
            .querySelector(".djs-hit")!;
        const pointer = pressOn(hit, at);
        pointer.moveTo({
            clientX: at.clientX + PAST_DRAG_THRESHOLD,
            clientY: at.clientY + PAST_DRAG_THRESHOLD,
        });
        windowErrors = recordWindowErrors();
        return { pointer, actor };
    }

    it("ends the gesture, so its release fires no story.changed and raises no error", async () => {
        const { pointer } = await holdAMoveOfAlice();

        await diagram!.events.none("story.changed", () => {
            diagram!.client.import(story("imported"));
            pointer.release();
        });

        expect(windowErrors!.errors).toEqual([]);
        expect(diagram!.client.export().domainStory.title).toBe("imported");
        expect(
            diagram!.services.get<CommandStack>("commandStack").canUndo(),
        ).toBe(false);
    });

    it("ends the gesture before the imported story replaces the one it runs on", async () => {
        const probe = gestureEndProbe();
        const { pointer } = await holdAMoveOfAlice([probe.module]);

        diagram!.client.import(story("imported"));
        pointer.release();

        expect(probe.ends).toEqual([{ candidateStaged: true }]);
    });

    it("leaves the gesture running when the rehearsal of the import is rejected, and its drop moves the element", async () => {
        const { pointer, actor } = await holdAMoveOfAlice([
            failingDrawOf(REJECTED_ELEMENT_ID),
        ]);
        const before = { x: actor().x, y: actor().y };
        const rejected = aStory()
            .titled("rejected")
            .actor(REJECTED_ELEMENT_ID, { label: "Bob" })
            .toDocument({});

        const errorLog = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});
        try {
            expect(() => diagram!.client.import(rejected)).toThrow(
                `injected draw failure at ${REJECTED_ELEMENT_ID}`,
            );
        } finally {
            errorLog.mockRestore();
        }
        const changed = diagram!.events.next("story.changed");
        pointer.release();
        await changed;

        expect(windowErrors!.errors).toEqual([]);
        expect(diagram!.client.export().domainStory.title).toBe("before");
        expect({ x: actor().x, y: actor().y }).not.toEqual(before);
    });
});
