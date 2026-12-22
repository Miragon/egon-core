import { aFlatStory, aStoryDocument } from "./builders/largeStories";
import { describeCanvasGrowth, growthCase } from "./growth/canvasGrowth";
import { TEST_ICON_SET } from "./helpers/testIconSet";

/**
 * The import of a story document draws it onto the canvas once, so it
 * scales with the size of the story document (ADR ARC-11). Browser tier,
 * because it fills a real diagram-js canvas (ADR TST-2).
 */
describeCanvasGrowth("an import", (clients) => [
    growthCase({
        name: "importing a flat story",
        build: async (size) => ({
            client: (await clients.fresh()).client,
            document: aStoryDocument(aFlatStory(size), TEST_ICON_SET),
        }),
        pass: ({ client, document }) => client.import(document),
    }),
]);
