import { aStoryWithSentences } from "./builders/largeStories";
import { describeCanvasGrowth, growthCase } from "./growth/canvasGrowth";

/**
 * A replay marks the elements of each replay step on the canvas, so
 * starting one and seeking through it scale with the size of the domain
 * story (ADR ARC-11). Browser tier, because the replay marks the graphics
 * of a real diagram-js canvas (ADR TST-2).
 */
describeCanvasGrowth("a replay", (clients) => [
    growthCase({
        name: "starting a replay",
        build: async (size) =>
            (await clients.showing(size, aStoryWithSentences)).client,
        pass: (client) => {
            client.startReplay();
            client.stopReplay();
        },
    }),
    growthCase({
        name: "seeking a replay to its last replay step and back",
        build: async (size) =>
            (await clients.showing(size, aStoryWithSentences)).client,
        pass: (client) => {
            client.startReplay();
            client.seekReplayStep(Number.MAX_SAFE_INTEGER);
            client.seekReplayStep(0);
            client.stopReplay();
        },
    }),
]);
