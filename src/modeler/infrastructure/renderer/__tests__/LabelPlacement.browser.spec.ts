import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type { Element } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addWorkObject,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * Browser tier (ADR TST-2): the label is placed while the renderer draws the
 * element on the canvas. Icon names are verbatim data (ADR ICO-1), so a name
 * that looks like another element type must not move the label.
 */

function squareIcon(): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        '<rect x="2" y="2" width="20" height="20" fill="#2ca02c"/>' +
        "</svg>"
    );
}

const ICONS = {
    name: "names that look like element types",
    actors: { Person: squareIcon(), "Sales:activity": squareIcon() },
    workObjects: { Document: squareIcon(), "Memo:actor": squareIcon() },
};

function labelPosition(modeler: TestModeler, element: Element) {
    const tspan = modeler.container.querySelector(
        `[data-element-id="${element.id}"] .djs-visual text.djs-label tspan`,
    )!;
    return { x: tspan.getAttribute("x"), y: tspan.getAttribute("y") };
}

describe("label placement", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    it("a work object's label sits where any work object's does, whatever its icon name holds", () => {
        modeler = createTestModeler({ icons: ICONS });
        const document = addWorkObject(modeler, {
            icon: "Document",
            name: "Invoice",
            point: { x: 150, y: 200 },
        });
        const memo = addWorkObject(modeler, {
            icon: "Memo:actor",
            name: "Invoice",
            point: { x: 400, y: 200 },
        });

        expect(labelPosition(modeler, memo).y).toBe(
            labelPosition(modeler, document).y,
        );
    });

    it("an actor's label sits where any actor's does, whatever its icon name holds", () => {
        modeler = createTestModeler({ icons: ICONS });
        const person = addActor(modeler, {
            icon: "Person",
            name: "Clerk",
            point: { x: 200, y: 200 },
        });
        const sales = addActor(modeler, {
            icon: "Sales:activity",
            name: "Clerk",
            point: { x: 200, y: 200 },
        });

        expect(labelPosition(modeler, sales)).toEqual(
            labelPosition(modeler, person),
        );
    });
});
