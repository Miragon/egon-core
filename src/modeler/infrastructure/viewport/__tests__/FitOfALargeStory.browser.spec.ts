import { attachedHost } from "@miragon/modeler-api/conformance";
import type Canvas from "diagram-js/lib/core/Canvas";
import { afterEach, describe, expect, it } from "vitest";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { TEST_ICON_SET } from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../../../domain";
import { createCollaborativeModeler } from "../../collaborative/createCollaborativeModeler";

/**
 * What a fit does with a story too large to be shown whole: it leaves the
 * view as it is, and neither the fit nor the import before it fails
 * (ADR EDT-1).
 *
 * Browser tier (ADR TST-2): every case imports a story, and the browser
 * measures the bounds the fit works with.
 */

const HOST_VIEW: ViewportData = { x: 50, y: 40, width: 400, height: 300 };

/** Two actors, the second one's right edge `width` right of the first. */
function storyOfWidth(width: number, left = 0): DomainStoryDocument {
    return aStory()
        .titled("Spread")
        .actor("alice", { at: { x: left, y: 100 } })
        .actor("bob", { at: { x: left + width - 75, y: 100 } })
        .toDocument(TEST_ICON_SET);
}

/** The largest coordinate the import accepts. */
const LARGEST = 3.4028234663852886e38;

/** Every position is one a story may have, but no float holds their distance. */
const WIDER_THAN_A_FLOAT = withWaypoints(
    aStory()
        .titled("Spread")
        .actor("alice", { at: { x: -LARGEST, y: 100 } })
        .actor("carol", { at: { x: 100, y: 100 } })
        .workObject("invoice", { at: { x: 300, y: 100 } })
        .activity("carol", "invoice", { label: "writes", number: 1 })
        .toDocument(TEST_ICON_SET),
    [
        { x: 0, y: 0 },
        { x: LARGEST, y: 0 },
    ],
);

/** The story with its one activity drawn along `waypoints`. */
function withWaypoints(
    story: DomainStoryDocument,
    waypoints: { x: number; y: number }[],
): DomainStoryDocument {
    const businessObjects = (
        story.domainStory.businessObjects as readonly object[]
    ).map((element) =>
        "waypoints" in element ? { ...element, waypoints } : element,
    ) as unknown as typeof story.domainStory.businessObjects;
    return { ...story, domainStory: { ...story.domainStory, businessObjects } };
}

const TOO_LARGE: [string, DomainStoryDocument][] = [
    ["2,000,000 wide", storyOfWidth(2_000_000)],
    ["wider than a 32-bit float", WIDER_THAN_A_FLOAT],
];

describe("fitting a story into an 800 × 600 canvas (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function show(story: DomainStoryDocument): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(story);
        return diagram;
    }

    it("shows a story 1,000,000 wide whole", async () => {
        const { client } = await show(storyOfWidth(1_000_000));

        client.fitToScreen();

        const { x, width } = client.getViewport();
        // diagram-js reads the scale back rounded to a thousandth.
        expect(width).toBe(800_000);
        expect(x).toBeCloseTo(0, 3);
    });

    it.each(TOO_LARGE)(
        "leaves the view as it is for a story %s",
        async (_size, story) => {
            const { client, events } = await show(story);
            client.setViewport(HOST_VIEW);
            await events.flush();

            await events.none("viewport.changed", () => client.fitToScreen());

            expect(client.getViewport()).toEqual(HOST_VIEW);
        },
    );

    it.each(TOO_LARGE)(
        "shows the view the host set before the fit once a hidden container is shown, for a story %s",
        async (_size, story) => {
            const { client, container, events, services } = await show(story);
            await events.flush();
            container.style.display = "none";
            client.setViewport(HOST_VIEW);
            client.fitToScreen();

            container.style.display = "";

            expect(client.getViewport()).toEqual(HOST_VIEW);
            // 800 px show 400 units: the canvas is at the view it reports.
            expect(services.get<Canvas>("canvas").viewbox().scale).toBe(2);
        },
    );
});

describe("the fit after an import of the collaborative client (browser)", () => {
    const mounted: (() => void)[] = [];

    afterEach(() => mounted.splice(0).forEach((unmount) => unmount()));

    it.each(
        TOO_LARGE.flatMap(([size, story]) => [
            [size, "without a free area", undefined, story] as const,
            [
                size,
                "with one",
                { insets: () => ({ top: 0, right: 0, bottom: 0, left: 200 }) },
                story,
            ] as const,
        ]),
    )(
        "resolves the import of a story %s, %s, and leaves the view as it is",
        async (_size, _area, freeArea, story) => {
            const modeler = createCollaborativeModeler({ freeArea });
            const host = attachedHost(800, 600);
            mounted.push(() => {
                modeler.destroy();
                host.parentElement?.remove();
            });
            modeler.attachTo(host);
            modeler.setViewState(HOST_VIEW);

            await expect(
                modeler.importText(JSON.stringify(story)),
            ).resolves.toEqual({ warnings: [] });

            expect(JSON.parse(modeler.exportText()).domainStory.title).toBe(
                "Spread",
            );
            expect(modeler.getViewState()).toEqual(HOST_VIEW);
            // The client hands out the view it kept when the canvas has none
            // to report, so ask the canvas too: 800 px show 400 units.
            expect(
                host
                    .querySelector<SVGGElement>(".djs-container .viewport")!
                    .getCTM()!.a,
            ).toBe(2);
        },
    );
});
