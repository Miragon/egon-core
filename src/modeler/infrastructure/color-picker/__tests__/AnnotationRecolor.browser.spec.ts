import { afterEach, describe, expect, it } from "vitest";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addAnnotation,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { ElementType } from "../../../../story/domain/elementTypes";
import type { ColorPickerCoordinator } from "../ColorPickerCoordinator";

/**
 * An annotation can be linked to several elements. Recoloring it recolors
 * every one of its annotation links, in the preview, in the command and in
 * its undo, not only the first link.
 *
 * Browser tier (ADR TST-2): the links are real diagram-js connections and the
 * preview paints their SVG paths.
 */
describe("recoloring an annotation with several annotation links", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    interface AnnotatedStory {
        readonly annotation: Shape;
        readonly links: readonly Connection[];
    }

    /** The import accepts a suffix on an annotation's element type (ADR DOC-1). */
    function suffixedAnnotation(current: TestModeler, point: Point): Shape {
        const shape = current.elementFactory.create("shape", {
            type: `${ElementType.ANNOTATION}Note`,
        } as Partial<Shape>);
        return current.modeling.createShape(
            shape,
            point,
            current.root as unknown as Shape,
        );
    }

    function annotationLinkedTwice(
        current: TestModeler,
        createAnnotation: (current: TestModeler, point: Point) => Shape = (
            modeler,
            point,
        ) => addAnnotation(modeler, { point }),
    ): AnnotatedStory {
        const actor = addActor(current, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(current, {
            point: { x: 400, y: 100 },
        });
        const annotation = createAnnotation(current, { x: 250, y: 300 });
        const links = [actor, workObject].map((source) =>
            connect(current, source, annotation, ElementType.ANNOTATION_LINK)!,
        );
        current.commandStack.clear();
        return { annotation, links };
    }

    function coordinator(current: TestModeler): {
        open(element: Shape): string;
        instance: ColorPickerCoordinator;
    } {
        const instance = current.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
        return {
            instance,
            open: (element) => {
                let requestId = "";
                const capture = (event: unknown) => {
                    requestId = (event as { requestId: string }).requestId;
                };
                // The picker answers only for the current selection.
                current.get<Selection>("selection").select(element);
                current.eventBus.on("dst.colorPicker.requested", capture);
                expect(instance.request(element)).toBe(true);
                current.eventBus.off("dst.colorPicker.requested", capture);
                return requestId;
            },
        };
    }

    const colorOf = (element: Shape | Connection) =>
        element.businessObject.pickedColor;

    function strokeOf(current: TestModeler, link: Connection): string {
        const path = current.canvas
            .getGraphics(link)
            .querySelector<SVGElement>(".djs-visual path");
        return getComputedStyle(path!).stroke;
    }

    it("recolors every link and undo restores every link", () => {
        modeler = createTestModeler();
        const { annotation, links } = annotationLinkedTwice(modeler);
        const picker = coordinator(modeler);

        picker.instance.confirm(picker.open(annotation), "#8844cc");

        expect([annotation, ...links].map(colorOf)).toEqual([
            "#8844cc",
            "#8844cc",
            "#8844cc",
        ]);
        modeler.commandStack.undo();
        expect([annotation, ...links].map(colorOf)).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
    });

    it("recoloring an annotation whose element type carries a suffix recolors its annotation links", () => {
        modeler = createTestModeler();
        const { annotation, links } = annotationLinkedTwice(
            modeler,
            suffixedAnnotation,
        );
        const picker = coordinator(modeler);

        picker.instance.confirm(picker.open(annotation), "#8844cc");

        expect([annotation, ...links].map(colorOf)).toEqual([
            "#8844cc",
            "#8844cc",
            "#8844cc",
        ]);
    });

    it("recolors a second link that alone shows another color", () => {
        modeler = createTestModeler();
        const { annotation, links } = annotationLinkedTwice(modeler);
        annotation.businessObject.pickedColor = "#8844cc";
        links[0]!.businessObject.pickedColor = "#8844cc";
        const picker = coordinator(modeler);

        picker.instance.confirm(picker.open(annotation), "#8844cc");

        expect(links.map(colorOf)).toEqual(["#8844cc", "#8844cc"]);
        expect(modeler.commandStack.canUndo()).toBe(true);
    });

    it("previews the picked color on every link", () => {
        modeler = createTestModeler();
        const { annotation, links } = annotationLinkedTwice(modeler);
        const picker = coordinator(modeler);

        picker.instance.preview(picker.open(annotation), "#22aa44");

        expect(links.map((link) => strokeOf(modeler!, link))).toEqual([
            "rgb(34, 170, 68)",
            "rgb(34, 170, 68)",
        ]);
    });
});
