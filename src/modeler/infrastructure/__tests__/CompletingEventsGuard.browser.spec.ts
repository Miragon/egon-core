import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type {
    Connection,
    Element as CanvasElement,
    Shape,
} from "diagram-js/lib/model/Types";

import { defaultIcons } from "../../../icons";
import { aStory } from "../../../__tests__/builders/aStory";
import { canvasEvent } from "../../../__tests__/helpers/canvasEvent";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    centreOf,
    clientPointOf,
    pressOn,
    type ClientPoint,
    type HeldPointer,
} from "../../../__tests__/helpers/pointer";
import { ElementTypes } from "../../../story/domain/elementTypes";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ColorPickerProvider } from "../../service/ColorPickerProvider";
import type { DomainStoryModeling } from "../modeling/DomainStoryModeling";

/**
 * The core's own journeys stop no event the core relies on (ADR ARC-10):
 * a listener of the core or of diagram-js that returns a value on such an
 * event would be reported here like an extension module's. Browser tier
 * (ADR TST-2): each journey drives diagram-js's own commands and pointer
 * handling on a real canvas.
 */

/** Further than Dragging's threshold of 5 px and MoveCanvas's of 15 px. */
const PAST_THRESHOLDS = 40;

function everyElementType(): DomainStoryDocument {
    return aStory()
        .titled("every element type")
        .actor("actor_alice", { label: "Alice", at: { x: 200, y: 200 } })
        .workObject("work_invoice", {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .workObject("work_receipt", {
            label: "Receipt",
            at: { x: 450, y: 400 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .group(["work_receipt"], { id: "group_archive", label: "Archive" })
        .annotation("annotation_note", {
            text: "checked monthly",
            annotates: "actor_alice",
            at: { x: 150, y: 400 },
        })
        .toDocument({
            actors: { ...defaultIcons.actors },
            workObjects: { ...defaultIcons.workObjects },
        });
}

function shifted(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

describe("the core's own journeys", () => {
    let diagram: TestDiagram;
    let reported: ReturnType<typeof vi.fn>;
    let resolvePicker: ((color: string) => void) | undefined;

    beforeEach(async () => {
        reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const colorPicker: ColorPickerProvider = () => ({
            result: new Promise<string | null>((resolve) => {
                resolvePicker = resolve;
            }),
            dispose: () => {},
        });
        diagram = await createTestDiagram({ colorPicker });
        diagram.client.import(everyElementType());
    });

    afterEach(() => {
        diagram.cleanup();
        resolvePicker = undefined;
        vi.unstubAllGlobals();
    });

    function get<T>(token: string): T {
        return diagram.services.get<T>(token);
    }

    function elementOf<T extends CanvasElement>(id: string): T {
        return get<ElementRegistry>("elementRegistry").get(id) as T;
    }

    function hitOf(id: string): Element {
        return get<ElementRegistry>("elementRegistry")
            .getGraphics(id)
            .querySelector(".djs-hit")!;
    }

    function emptyCanvas(): SVGElement {
        const canvas = get<Canvas>("canvas");
        return get<ElementRegistry>("elementRegistry").getGraphics(
            canvas.getRootElement(),
        );
    }

    function canvasPoint(point: { x: number; y: number }): ClientPoint {
        return clientPointOf(get<Canvas>("canvas"), point);
    }

    function dragTo(pointer: HeldPointer, at: ClientPoint): void {
        pointer.moveTo(at, emptyCanvas());
        pointer.release();
    }

    it("import a story with every element type", () => {
        expect(get<ElementRegistry>("elementRegistry").getAll().length).toBe(8);
        expect(reported).not.toHaveBeenCalled();
    });

    it("move, resize and connect", () => {
        const at = centreOf(hitOf("actor_alice"));
        dragTo(pressOn(hitOf("actor_alice"), at), shifted(at, PAST_THRESHOLDS));

        get<Selection>("selection").select(elementOf("group_archive"));
        const handle = diagram.container.querySelector(
            ".djs-resizer-group_archive.djs-resizer-se .djs-resizer-hit",
        )!;
        const handleAt = centreOf(handle);
        dragTo(pressOn(handle, handleAt), shifted(handleAt, PAST_THRESHOLDS));

        get<DomainStoryModeling>("modeling").connect(
            elementOf<Shape>("actor_alice"),
            elementOf<Shape>("work_receipt"),
            { type: ElementTypes.ACTIVITY } as Partial<Connection>,
        );

        expect(elementOf<Shape>("actor_alice").x).not.toBe(200);
        expect(
            diagram.client.export().domainStory.businessObjects,
        ).toHaveLength(8);
        expect(reported).not.toHaveBeenCalled();
    });

    it("drag a bendpoint", () => {
        const canvas = get<Canvas>("canvas");
        const connection = elementOf<Connection>("activity_writes");
        const dragging = get<Dragging>("dragging");
        dragging.setOptions({ manual: true });
        const [start, end] = connection.waypoints;
        const middle = { x: (start!.x + end!.x) / 2, y: start!.y };

        get<BendpointMove>("bendpointMove").start(
            canvasEvent(canvas, middle),
            connection,
            1,
            true,
        );
        (dragging.move as (event: unknown) => void)(
            canvasEvent(canvas, { x: middle.x, y: middle.y + 60 }),
        );
        (dragging.end as () => void)();

        expect(elementOf<Connection>("activity_writes").waypoints).toHaveLength(
            3,
        );
        expect(reported).not.toHaveBeenCalled();
    });

    it("pan with the hand tool", () => {
        const canvas = get<Canvas>("canvas");
        const before = canvas.viewbox().x;
        get<EditorActions>("editorActions").trigger("handTool", {});
        const at = canvasPoint({ x: 300, y: 600 });

        dragTo(pressOn(emptyCanvas(), at), shifted(at, PAST_THRESHOLDS));

        expect(canvas.viewbox().x).not.toBe(before);
        expect(reported).not.toHaveBeenCalled();
    });

    it("edit a label", () => {
        const directEditing = get<{
            activate(element: CanvasElement): unknown;
            complete(): void;
            _textbox: { content: HTMLElement };
        }>("directEditing");

        directEditing.activate(elementOf("work_invoice"));
        directEditing._textbox.content.innerText = "Bill";
        directEditing.complete();

        expect(elementOf<Shape>("work_invoice").businessObject.name).toBe(
            "Bill",
        );
        expect(reported).not.toHaveBeenCalled();
    });

    it("use the color picker", async () => {
        const actor = elementOf<Shape>("actor_alice");
        get<Selection>("selection").select(actor);
        const entry =
            get<ContextPad>("contextPad").getEntries(actor)["colorChange"];

        (entry!.action as any).click({ clientX: 420, clientY: 180 }, actor);
        resolvePicker!("#ff0000");
        await diagram.events.flush();

        expect(actor.businessObject.pickedColor).toBe("#ff0000");
        expect(reported).not.toHaveBeenCalled();
    });

    it("replay", () => {
        diagram.client.startReplay();
        diagram.client.nextReplayStep();
        diagram.client.previousReplayStep();
        const stopped = diagram.client.stopReplay();

        expect(stopped.active).toBe(false);
        expect(reported).not.toHaveBeenCalled();
    });

    it("undo and redo", () => {
        get<DomainStoryModeling>("modeling").moveShape(
            elementOf<Shape>("actor_alice"),
            { x: 20, y: 0 },
        );
        const editorActions = get<EditorActions>("editorActions");

        editorActions.trigger("undo", {});
        expect(elementOf<Shape>("actor_alice").x).toBe(200);
        editorActions.trigger("redo", {});

        expect(elementOf<Shape>("actor_alice").x).toBe(220);
        expect(reported).not.toHaveBeenCalled();
    });

    it("export", async () => {
        diagram.client.export();
        await diagram.client.exportSVG();
        await diagram.client.exportPNG();

        expect(reported).not.toHaveBeenCalled();
    });

    it("destroy", () => {
        diagram.client.import(everyElementType());

        diagram.client.destroy();

        expect(reported).not.toHaveBeenCalled();
    });
});
