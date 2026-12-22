import { afterEach, describe, expect, it } from "vitest";

import {
    aFlatStory,
    anIconSet,
    aStoryDocument,
    aStoryWithSentences,
} from "./builders/largeStories";
import {
    expectNearLinearGrowth,
    type GrowthCase,
} from "./growth/expectNearLinearGrowth";
import {
    createTestDiagram,
    type TestDiagram,
} from "./helpers/createTestDiagram";
import { TEST_ICON_SET } from "./helpers/testIconSet";
import { HostIconRegistrations } from "../iconSet/domain/HostIconRegistrations";
import type { IconDictionaryService } from "../iconSet/service/IconDictionaryService";
import type { DiagramJsStoryGraph } from "../modeler/infrastructure/elements/DiagramJsStoryGraph";
import { Dictionary } from "../story/domain/dictionary";
import type { ElementRecord } from "../story/domain/elementRecord";

/**
 * Every pass that runs once per import, draw or replay over the canvas or the
 * icon set scales with the size of the story document (ADR ARC-11). Browser
 * tier, because each pass reads or fills a real diagram-js canvas or the
 * icon stylesheet of a live client (ADR TST-2).
 */

/**
 * The cases whose pass is not near-linear yet. Each is skipped until the
 * change that fixes its pass removes it here.
 */
const PENDING: readonly string[] = [];

/**
 * The clients of one growth case. The read-only passes share one client per
 * size between their runs, so each canvas is drawn once, outside the timer,
 * although the harness visits the sizes in turn.
 */
class Clients {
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

const clients = new Clients();

afterEach(() => clients.cleanup());

const CASES: readonly GrowthCase<never>[] = [
    growthCase({
        name: "restoring host registrations into the icon stylesheet",
        build: async (size) => ({
            icons: (
                await clients.showing(0, () => [])
            ).services.get<IconDictionaryService>(
                "domainStoryIconDictionaryService",
            ),
            registrations: HostIconRegistrations.none().withChosenIconSet({
                actors: Dictionary.fromRecord(anIconSet(size).actors),
                workObjects: new Dictionary<string>(),
            }),
        }),
        pass: ({ icons, registrations }) =>
            icons.restoreHostRegistrations(registrations),
    }),
    growthCase({
        name: "the story graph of a flat canvas",
        build: async (size) =>
            (
                await clients.showing(size, aFlatStory)
            ).services.get<DiagramJsStoryGraph>("domainStoryGraph"),
        pass: (storyGraph) => storyGraph.storyGraph(),
        // One read of a canvas the browser can hold is too quick to time.
        // Twenty reads time the largest canvases it holds, where a read
        // that looks up each element's drawing order grows quadratically.
        repeat: 20,
        pure: true,
        snapshot: (storyGraph) => JSON.stringify(storyGraph.storyGraph()),
    }),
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
    growthCase({
        name: "importing a flat story",
        build: async (size) => ({
            client: (await clients.fresh()).client,
            document: aStoryDocument(aFlatStory(size), TEST_ICON_SET),
        }),
        pass: ({ client, document }) => client.import(document),
    }),
];

describe("a pass over the canvas or the icon set grows near-linearly", () => {
    it("lists only cases that exist as pending", () => {
        const names = CASES.map(({ name }) => name);
        expect(PENDING.filter((name) => !names.includes(name))).toEqual([]);
    });

    it("runs where the harness can collect garbage between its runs", () => {
        expect(typeof (globalThis as { gc?: unknown }).gc).toBe("function");
    });

    it.for(CASES.map((growth) => [growth.name, growth] as const))(
        "%s",
        { timeout: 300_000 },
        async ([name, growth], context) => {
            if (PENDING.includes(name)) {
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

/** Lets one list hold cases of different inputs. */
function growthCase<Input>(growth: GrowthCase<Input>): GrowthCase<never> {
    return growth as unknown as GrowthCase<never>;
}
