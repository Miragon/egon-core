import { describe, expect, it } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { DomainStoryIdFactory } from "../../id-factory/DomainStoryIdFactory";
import { DomainStoryElementFactory } from "../DomainStoryElementFactory";

/**
 * Unit tier: creating a shape only builds the element; nothing reaches the
 * canvas until a command adds it.
 */

function aFactory(): DomainStoryElementFactory {
    return new DomainStoryElementFactory(
        new DomainStoryIdFactory(() => 0, new EventBus()),
    );
}

function sizeOf(shape: Shape): { width: number; height: number } {
    return { width: shape.width, height: shape.height };
}

describe("DomainStoryElementFactory", () => {
    it("creates a group whose element type carries a suffix at 300 × 200", () => {
        const shape = aFactory().createShape({
            type: "domainStory:groupX",
        } as Partial<Shape>);

        expect(sizeOf(shape)).toEqual({ width: 300, height: 200 });
    });

    it("creates an annotation whose element type carries a suffix at 100 × 30", () => {
        const shape = aFactory().createShape({
            type: "domainStory:textAnnotationNote",
        } as Partial<Shape>);

        expect(sizeOf(shape)).toEqual({ width: 100, height: 30 });
    });

    it("keeps the size given with the attributes", () => {
        const shape = aFactory().createShape({
            type: "domainStory:group",
            width: 120,
            height: 80,
        } as Partial<Shape>);

        expect(sizeOf(shape)).toEqual({ width: 120, height: 80 });
    });
});
