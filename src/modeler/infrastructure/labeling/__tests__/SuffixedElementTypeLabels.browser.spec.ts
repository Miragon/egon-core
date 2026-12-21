import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import type { DomainStoryLabelEditingProvider } from "../DomainStoryLabelEditingProvider";

/**
 * Browser tier (ADR TST-2): the elements are created on the canvas. The import
 * accepts a suffix after every element type, so an annotation or a group
 * whose type carries one must be edited like any other annotation or group.
 */

const SUFFIXED_ANNOTATION = "domainStory:textAnnotationNote";
const PLAIN_ANNOTATION = "domainStory:textAnnotation";
const SUFFIXED_GROUP = "domainStory:groupX";

function addShape(
    modeler: TestModeler,
    type: string,
    size: { width: number; height: number },
    point: { x: number; y: number },
): Shape {
    const shape = modeler.elementFactory.create("shape", {
        type,
        ...size,
    } as Partial<Shape>);
    return modeler.modeling.createShape(
        shape,
        point,
        modeler.root as unknown as Shape,
    );
}

describe("label editing of an element type with a suffix", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    function provider(): DomainStoryLabelEditingProvider {
        return modeler!.get<DomainStoryLabelEditingProvider>(
            "domainStoryLabelEditingProvider",
        );
    }

    it("opens a resizable label editor on an annotation with a suffix", () => {
        modeler = createTestModeler();
        const annotation = addShape(
            modeler,
            SUFFIXED_ANNOTATION,
            { width: 100, height: 30 },
            { x: 300, y: 300 },
        );

        expect(provider().activate(annotation).options).toEqual({
            resizable: true,
            autoResize: true,
        });
    });

    it("resizes an annotation with a suffix to its new text, as it does any annotation", () => {
        modeler = createTestModeler();
        const plain = addShape(
            modeler,
            PLAIN_ANNOTATION,
            { width: 100, height: 30 },
            { x: 200, y: 300 },
        );
        const suffixed = addShape(
            modeler,
            SUFFIXED_ANNOTATION,
            { width: 100, height: 30 },
            { x: 500, y: 300 },
        );
        const text =
            "a text far longer than one line of an annotation that is only " +
            "one hundred pixels wide";

        modeler.modeling.updateLabel(plain, text);
        modeler.modeling.updateLabel(suffixed, text);

        expect({ width: suffixed.width, height: suffixed.height }).toEqual({
            width: plain.width,
            height: plain.height,
        });
        expect(plain.height).not.toBe(30);
    });

    it("gives an annotation with a suffix the edit box of an annotation", () => {
        modeler = createTestModeler();
        const plain = addShape(
            modeler,
            PLAIN_ANNOTATION,
            { width: 100, height: 30 },
            { x: 200, y: 300 },
        );
        const suffixed = addShape(
            modeler,
            SUFFIXED_ANNOTATION,
            { width: 100, height: 30 },
            { x: 500, y: 300 },
        );

        const plainBox = provider().getEditingBBox(plain);
        const suffixedBox = provider().getEditingBBox(suffixed);

        expect(plainBox.bounds).toHaveProperty("minHeight");
        expect(suffixedBox.bounds).toEqual({
            ...plainBox.bounds,
            x: suffixedBox.bounds.x,
            y: suffixedBox.bounds.y,
        });
        expect(suffixedBox.style).toEqual(plainBox.style);
    });

    it("sizes an annotation with a suffix to the edit box its text is committed from", () => {
        modeler = createTestModeler();
        const annotation = addShape(
            modeler,
            SUFFIXED_ANNOTATION,
            { width: 100, height: 30 },
            { x: 300, y: 300 },
        );
        const box = modeler.canvas.getAbsoluteBBox(annotation);

        provider().update(annotation, "short", "", {
            ...box,
            width: box.width * 2.5,
            height: box.height * 4,
        });

        expect({ width: annotation.width, height: annotation.height }).toEqual({
            width: 250,
            height: 120,
        });
    });

    it("gives a group with a suffix the edit box of a group", () => {
        modeler = createTestModeler();
        const group = addShape(
            modeler,
            SUFFIXED_GROUP,
            { width: 400, height: 200 },
            { x: 300, y: 300 },
        );

        expect(provider().getEditingBBox(group).bounds).toMatchObject({
            minWidth: 160,
            maxWidth: 400,
        });
    });
});
