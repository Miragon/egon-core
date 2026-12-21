import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Element, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    clickOn,
    clientPointOf,
    pressOn,
    type HeldPointer,
} from "../../../../__tests__/helpers/pointer";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * The notation's connection grammar, observed where the user meets it: a
 * real bendpoint drag that moves one end of an activity or an annotation
 * link, and a real connect from the context pad. diagram-js retries a denied
 * reconnect, and a denied connect, with the two ends swapped, so a verdict
 * that is right for one orientation can still land a reversed connection.
 * Every case therefore asserts the exported story, never the verdict.
 *
 * The expected outcomes come from the notation, not from the rules: an
 * activity runs between actors and work objects, never from one actor to
 * another; an annotation link joins exactly one annotation to the element it
 * annotates, which may be an actor, a work object or a group; nothing
 * connects to the background.
 *
 * Browser tier (ADR TST-2): the drags run diagram-js's own pointer handling
 * on a real canvas, and a drop runs `canvas.addConnection`.
 */

const ACTIVITY = ElementType.ACTIVITY;
const ANNOTATION_LINK = ElementType.ANNOTATION_LINK;

/**
 * alice → invoice is a numbered activity, invoice → carol an unnumbered one,
 * and `remark` annotates the invoice. dave, memo, the empty `archive` group
 * and `note` are the candidates a drag or a connect lands on; the point
 * `BACKGROUND` lies on the empty background.
 */
function storyDocument(): DomainStoryDocument {
    return aStory()
        .actor("alice", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 100, y: 100 },
        })
        .workObject("invoice", {
            icon: TEST_ICON_NAMES.document,
            at: { x: 400, y: 100 },
        })
        .actor("carol", {
            icon: TEST_ICON_NAMES.person,
            at: { x: 700, y: 100 },
        })
        .activity("alice", "invoice", { id: "writes", number: 1 })
        .activity("invoice", "carol", { id: "sends" })
        .annotation("remark", {
            annotates: "invoice",
            at: { x: 390, y: 260 },
        })
        .actor("dave", { icon: TEST_ICON_NAMES.person, at: { x: 100, y: 420 } })
        .workObject("memo", {
            icon: TEST_ICON_NAMES.document,
            at: { x: 300, y: 420 },
        })
        .group([], {
            id: "archive",
            at: { x: 480, y: 380 },
            size: { width: 160, height: 160 },
        })
        .annotation("note", { at: { x: 690, y: 440 } })
        .toDocument(TEST_ICON_SET);
}

const BACKGROUND: Point = { x: 250, y: 300 };

/** What a drop lands on: one of the candidates, or the empty background. */
type Candidate = "dave" | "memo" | "archive" | "note" | "background";

const CANDIDATES: Readonly<Record<string, Candidate>> = {
    "an actor": "dave",
    "a work object": "memo",
    "a group": "archive",
    "an annotation": "note",
    "the background": "background",
};

interface Endpoints {
    readonly type: string;
    readonly source: string;
    readonly target: string;
}

interface Session {
    readonly diagram: TestDiagram;
    element(id: string): Element;
    /** The diagram-js graphics a drop over the candidate hovers. */
    graphicsOf(candidate: Candidate): SVGElement;
    /** Where a drop over the candidate lands, in diagram coordinates. */
    pointOf(candidate: Candidate): Point;
    clientPoint(point: Point): { clientX: number; clientY: number };
}

async function sessionShowing(document: DomainStoryDocument): Promise<Session> {
    const diagram = await createTestDiagram();
    diagram.client.import(document);
    const get = <T>(token: string): T => diagram.services.get<T>(token);
    const registry = get<ElementRegistry>("elementRegistry");
    const canvas = get<Canvas>("canvas");
    const element = (id: string): Element => {
        const found = registry.get(id) as Element | undefined;
        if (!found) throw new Error(`No element ${id} on the canvas`);
        return found;
    };
    return {
        diagram,
        element,
        graphicsOf: (candidate) =>
            candidate === "background"
                ? registry.getGraphics(canvas.getRootElement())
                : registry.getGraphics(element(candidate)),
        pointOf: (candidate) => {
            if (candidate === "background") return BACKGROUND;
            const shape = element(candidate) as Shape;
            return {
                x: shape.x + shape.width / 2,
                y: shape.y + shape.height / 2,
            };
        },
        clientPoint: (point) => clientPointOf(canvas, point),
    };
}

/** Every activity and annotation link of the exported story, by id. */
function connectionsOf(
    document: DomainStoryDocument,
): Record<string, Endpoints> {
    const connections: Record<string, Endpoints> = {};
    for (const record of document.domainStory.businessObjects) {
        const { id, type, source, target } = record as unknown as {
            id: string;
            type: string;
            source?: string;
            target?: string;
        };
        if (type === ACTIVITY || type === ANNOTATION_LINK) {
            connections[id] = {
                type,
                source: source ?? "",
                target: target ?? "",
            };
        }
    }
    return connections;
}

/**
 * Moves off the press first, so the drag is under way before it hovers the
 * candidate, as a user's pointer is; then drops on the candidate's centre.
 */
function dropOn(
    session: Session,
    pointer: HeldPointer,
    from: Point,
    candidate: Candidate,
): void {
    pointer.moveTo(session.clientPoint({ x: from.x + 20, y: from.y + 20 }));
    pointer.moveTo(
        session.clientPoint(session.pointOf(candidate)),
        session.graphicsOf(candidate),
    );
    pointer.release();
}

/**
 * Presses the bendpoint at one end of the connection, the way a user grabs
 * it: on the connection's line, where its first or last waypoint lies.
 */
function dragEndOnto(
    session: Session,
    connectionId: string,
    end: "start" | "end",
    candidate: Candidate,
): void {
    const connection = session.element(connectionId) as Connection;
    const waypoints = connection.waypoints;
    const grabbed = waypoints[end === "start" ? 0 : waypoints.length - 1]!;
    const line = session.diagram.container.querySelector(
        `.djs-element[data-element-id="${connectionId}"] .djs-hit`,
    )!;

    const pointer = pressOn(line, session.clientPoint(grabbed));
    dropOn(session, pointer, grabbed, candidate);
}

/** Selects the source so its context pad opens, then connects from it. */
function connectFrom(
    session: Session,
    sourceId: string,
    candidate: Candidate,
): void {
    const source = session.element(sourceId) as Shape;
    session.diagram.services.get<Selection>("selection").select(source);
    const entry = connectEntry(session);
    expect(entry, "the context pad offers no connect entry").not.toBeNull();

    const pointer = clickOn(entry!);
    dropOn(
        session,
        pointer,
        { x: source.x + source.width / 2, y: source.y + source.height / 2 },
        candidate,
    );
}

function connectEntry(session: Session): HTMLElement | null {
    return session.diagram.container.querySelector<HTMLElement>(
        '.djs-context-pad.open [data-action="connect"]',
    );
}

function describeEndpoints({ type, source, target }: Endpoints): string {
    const elementType =
        type === ACTIVITY ? "an activity" : "an annotation link";
    return `${elementType} ${source} → ${target}`;
}

interface ReconnectCase {
    readonly connection: string;
    /** The connection in words, for the test name. */
    readonly subject: string;
    readonly end: "start" | "end";
    readonly onto: string;
    /** The connection after the drop; `unchanged` leaves the story as it was. */
    readonly expected: Endpoints | "unchanged";
    readonly outcome: string;
}

const reconnectCases = (
    connection: string,
    subject: string,
    end: "start" | "end",
    outcomes: Readonly<Record<string, Endpoints | "unchanged">>,
): ReconnectCase[] =>
    Object.entries(outcomes).map(([onto, expected]) => ({
        connection,
        subject,
        end,
        onto,
        expected,
        outcome:
            expected === "unchanged"
                ? "changes nothing"
                : `makes it ${describeEndpoints(expected)}`,
    }));

const WRITES = "the numbered activity alice → invoice";
const SENDS = "the unnumbered activity invoice → carol";
const REMARKS = "the annotation link invoice → remark";

const RECONNECT_CASES: readonly ReconnectCase[] = [
    ...reconnectCases("writes", WRITES, "start", {
        "an actor": { type: ACTIVITY, source: "dave", target: "invoice" },
        "a work object": { type: ACTIVITY, source: "memo", target: "invoice" },
        "a group": "unchanged",
        "an annotation": "unchanged",
        "the background": "unchanged",
    }),
    ...reconnectCases("writes", WRITES, "end", {
        // From one actor to another, in either direction, is no activity.
        "an actor": "unchanged",
        "a work object": { type: ACTIVITY, source: "alice", target: "memo" },
        "a group": "unchanged",
        "an annotation": "unchanged",
        "the background": "unchanged",
    }),
    ...reconnectCases("sends", SENDS, "start", {
        "an actor": "unchanged",
        "a work object": { type: ACTIVITY, source: "memo", target: "carol" },
        "a group": "unchanged",
        "an annotation": "unchanged",
        "the background": "unchanged",
    }),
    ...reconnectCases("sends", SENDS, "end", {
        "an actor": { type: ACTIVITY, source: "invoice", target: "dave" },
        "a work object": { type: ACTIVITY, source: "invoice", target: "memo" },
        "a group": "unchanged",
        "an annotation": "unchanged",
        "the background": "unchanged",
    }),
    // Its start is the annotated element, its end the annotation.
    ...reconnectCases("annotation_link_1", REMARKS, "start", {
        "an actor": { type: ANNOTATION_LINK, source: "dave", target: "remark" },
        "a work object": {
            type: ANNOTATION_LINK,
            source: "memo",
            target: "remark",
        },
        "a group": {
            type: ANNOTATION_LINK,
            source: "archive",
            target: "remark",
        },
        "an annotation": "unchanged",
        "the background": "unchanged",
    }),
    ...reconnectCases("annotation_link_1", REMARKS, "end", {
        "an actor": "unchanged",
        "a work object": "unchanged",
        "a group": "unchanged",
        "an annotation": {
            type: ANNOTATION_LINK,
            source: "invoice",
            target: "note",
        },
        "the background": "unchanged",
    }),
];

interface ConnectCase {
    readonly from: string;
    /** The source in words, for the test name. */
    readonly subject: string;
    readonly onto: string;
    /** The new connection; `none` leaves the story as it was. */
    readonly expected: Endpoints | "none";
    readonly outcome: string;
}

const connectCases = (
    from: string,
    subject: string,
    outcomes: Readonly<Record<string, Endpoints | "none">>,
): ConnectCase[] =>
    Object.entries(outcomes).map(([onto, expected]) => ({
        from,
        subject,
        onto,
        expected,
        outcome:
            expected === "none"
                ? "draws nothing"
                : `draws ${describeEndpoints(expected)}`,
    }));

const CONNECT_CASES: readonly ConnectCase[] = [
    ...connectCases("alice", "the actor alice", {
        "an actor": "none",
        "a work object": { type: ACTIVITY, source: "alice", target: "memo" },
        "a group": "none",
        "an annotation": {
            type: ANNOTATION_LINK,
            source: "alice",
            target: "note",
        },
        "the background": "none",
    }),
    ...connectCases("invoice", "the work object invoice", {
        "an actor": { type: ACTIVITY, source: "invoice", target: "dave" },
        "a work object": { type: ACTIVITY, source: "invoice", target: "memo" },
        "a group": "none",
        "an annotation": {
            type: ANNOTATION_LINK,
            source: "invoice",
            target: "note",
        },
        "the background": "none",
    }),
];

describe("the connection grammar under real pointer input", () => {
    let session: Session | undefined;

    afterEach(() => {
        session?.diagram.cleanup();
        session = undefined;
    });

    describe("a bendpoint drag of one end of a connection", () => {
        it.each(RECONNECT_CASES)(
            "$subject: its $end dropped on $onto $outcome",
            async ({ connection, end, onto, expected }) => {
                session = await sessionShowing(storyDocument());
                const before = session.diagram.client.export();

                dragEndOnto(session, connection, end, CANDIDATES[onto]!);

                const after = session.diagram.client.export();
                if (expected === "unchanged") {
                    expect(after).toEqual(before);
                } else {
                    expect(connectionsOf(after)).toEqual({
                        ...connectionsOf(before),
                        [connection]: expected,
                    });
                }
            },
        );
    });

    describe("a connect from the context pad", () => {
        it.each(CONNECT_CASES)(
            "from $subject onto $onto $outcome",
            async ({ from, onto, expected }) => {
                session = await sessionShowing(storyDocument());
                const before = session.diagram.client.export();

                connectFrom(session, from, CANDIDATES[onto]!);

                const after = session.diagram.client.export();
                if (expected === "none") {
                    expect(after).toEqual(before);
                } else {
                    const added = Object.entries(connectionsOf(after))
                        .filter(([id]) => !(id in connectionsOf(before)))
                        .map(([, endpoints]) => endpoints);
                    expect(added).toEqual([expected]);
                    expect(connectionsOf(after)).toEqual(
                        expect.objectContaining(connectionsOf(before)),
                    );
                }
            },
        );

        // Neither can be an end of an activity, so neither offers to start one.
        it.each([
            { subject: "the group archive", id: "archive" },
            { subject: "the annotation remark", id: "remark" },
        ])("$subject offers no connect entry", async ({ id }) => {
            session = await sessionShowing(storyDocument());

            session.diagram.services
                .get<Selection>("selection")
                .select(session.element(id));

            expect(
                session.diagram.container.querySelector(
                    ".djs-context-pad.open",
                ),
            ).not.toBeNull();
            expect(connectEntry(session)).toBeNull();
        });
    });
});
