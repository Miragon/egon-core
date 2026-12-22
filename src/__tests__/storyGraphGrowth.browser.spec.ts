import { aFlatStory } from "./builders/largeStories";
import { describeCanvasGrowth, growthCase } from "./growth/canvasGrowth";
import type { DiagramJsStoryGraph } from "../modeler/infrastructure/elements/DiagramJsStoryGraph";

/**
 * The story graph reads every element of the canvas once, so it scales with
 * the size of the domain story (ADR ARC-11). Browser tier, because it reads
 * a real diagram-js canvas (ADR TST-2).
 */
describeCanvasGrowth("the story graph", (clients) => [
    growthCase({
        name: "the story graph of a flat canvas",
        build: async (size) =>
            (
                await clients.showing(size, aFlatStory)
            ).services.get<DiagramJsStoryGraph>("domainStoryGraph"),
        pass: (storyGraph) => storyGraph.storyGraph(),
        // One read is too quick to time, so two thousand reads time
        // canvases of up to 2,000 elements. Beyond about 4,000 elements a
        // read of a real canvas outgrows Chromium's caches and grows faster
        // than linearly whatever it does, more so beside other test workers;
        // `storyGraphGrowth.spec.ts` times the drawing order, which a lookup
        // per element made quadratic, at sizes where that shows.
        repeat: 2_000,
        largestSize: 2_000,
        pure: true,
        snapshot: (storyGraph) => JSON.stringify(storyGraph.storyGraph()),
    }),
]);
