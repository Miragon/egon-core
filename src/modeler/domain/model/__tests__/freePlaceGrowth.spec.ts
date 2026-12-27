import { describe, it } from "vitest";

import { expectNearLinearGrowth } from "../../../../__tests__/growth/expectNearLinearGrowth";
import { freePlaceFrom } from "../FreePlace";

/**
 * Every element may lie on the way from the start, so a search that asked
 * every element at every place would grow with the square of the story
 * (ADR ARC-11).
 */
describe("finding a free place grows near-linearly", () => {
    it(
        "with every element of the story in the way, the furthest listed first",
        { timeout: 120_000 },
        async () => {
            await expectNearLinearGrowth({
                name: "a free place past every element of the story",
                build: (size) =>
                    Array.from({ length: size }, (_, index) => ({
                        x: 20 * (size - 1 - index),
                        y: 20 * (size - 1 - index),
                        width: 0,
                        height: 0,
                    })),
                pass: (others) => freePlaceFrom({ x: 0, y: 0 }, others),
                // Timed once, the search reaches 10 ms only at sizes where
                // its set has left the CPU caches.
                from: 250,
                repeat: 200,
                pure: true,
            });
        },
    );
});
