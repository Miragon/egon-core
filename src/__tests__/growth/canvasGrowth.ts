import { afterEach, describe, expect, it } from "vitest";

import { aStoryDocument } from "../builders/largeStories";
import {
    createTestDiagram,
    type TestDiagram,
} from "../helpers/createTestDiagram";
import { TEST_ICON_SET } from "../helpers/testIconSet";
import type { ElementRecord } from "../../story/domain/elementRecord";
import {
    expectNearLinearGrowth,
    type GrowthCase,
} from "./expectNearLinearGrowth";

/**
 * The growth cases of the passes over the canvas or the icon set, such as an
 * import, a replay or a selection (ADR ARC-11), in the browser tier because
 * each reads or fills a real diagram-js canvas or the icon stylesheet of a
 * live client (ADR TST-2). Each spec file declares the cases of one area,
 * so the browser project runs the areas in parallel.
 */

/**
 * The clients of one growth case. The read-only passes share one client per
 * size between their runs, so each canvas is drawn once, outside the timer,
 * although the harness visits the sizes in turn.
 */
export class Clients {
    private readonly showingSize = new Map<number, TestDiagram>();
    private latest: TestDiagram | undefined;

    /** A new client, after the one before is gone. */
    async fresh(): Promise<TestDiagram> {
        this.latest?.cleanup();
        this.latest = await createTestDiagram();
        return this.latest;
    }

    /** A client that shows `elements(size)`, drawn once per size. */
    async showing(
        size: number,
        elements: (size: number) => ElementRecord[],
    ): Promise<TestDiagram> {
        let diagram = this.showingSize.get(size);
        if (!diagram) {
            diagram = await createTestDiagram();
            diagram.client.import(
                aStoryDocument(elements(size), TEST_ICON_SET),
            );
            this.showingSize.set(size, diagram);
        }
        return diagram;
    }

    cleanup(): void {
        this.latest?.cleanup();
        this.latest = undefined;
        this.showingSize.forEach((diagram) => diagram.cleanup());
        this.showingSize.clear();
    }
}

/** Lets one list hold cases of different inputs. */
export function growthCase<Input>(
    growth: GrowthCase<Input>,
): GrowthCase<never> {
    return growth as unknown as GrowthCase<never>;
}

/**
 * Declares the growth cases of one area. `pending` names the cases whose
 * pass is not near-linear yet: each is skipped until the change that fixes
 * its pass removes it there.
 */
export function describeCanvasGrowth(
    area: string,
    cases: (clients: Clients) => readonly GrowthCase<never>[],
    pending: readonly string[] = [],
): void {
    const clients = new Clients();
    const growthCases = cases(clients);

    describe(`${area} grows near-linearly`, () => {
        afterEach(() => clients.cleanup());

        it("lists only cases that exist as pending", () => {
            const names = growthCases.map(({ name }) => name);
            expect(pending.filter((name) => !names.includes(name))).toEqual([]);
        });

        it("runs where the harness can collect garbage between its runs", () => {
            expect(typeof (globalThis as { gc?: unknown }).gc).toBe("function");
        });

        it.for(growthCases.map((growth) => [growth.name, growth] as const))(
            "%s",
            { timeout: 300_000 },
            async ([name, growth], context) => {
                if (pending.includes(name)) {
                    context.skip("fixed by its own slice");
                }
                // A canvas of more elements would take gigabytes of memory.
                await expectNearLinearGrowth({
                    from: 250,
                    largestSize: 32_768,
                    ...growth,
                });
            },
        );
    });
}
