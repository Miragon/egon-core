import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";

import { aStory } from "../../builders/aStory";
import { createTestDiagram, type TestDiagram } from "../createTestDiagram";
import { swapOnNextImport } from "../swapOnNextImport";

/**
 * The helper specs use to reach the swap an import takes instead of
 * applying in place (ADR ARC-8). Browser tier (ADR TST-2): it imports into
 * a real canvas.
 */

function story(title: string) {
    return aStory()
        .titled(title)
        .actor("actor_alice", { label: "Alice" })
        .toDocument({});
}

function canvasElement(diagram: TestDiagram): SVGSVGElement {
    return diagram.container.querySelector<SVGSVGElement>(
        ".djs-container > svg",
    )!;
}

describe("swapOnNextImport", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    it("makes the next import replace the canvas element, and the one after it apply in place", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(story("first"));
        const first = canvasElement(diagram);

        swapOnNextImport(diagram.services.get<CommandStack>("commandStack"));
        diagram.client.import(story("second"));
        const second = canvasElement(diagram);
        diagram.client.import(story("third"));

        expect(second).not.toBe(first);
        expect(first.isConnected).toBe(false);
        expect(canvasElement(diagram)).toBe(second);
        expect(diagram.client.export().domainStory.title).toBe("third");
    });
});
