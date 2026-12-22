import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type EventBus from "diagram-js/lib/core/EventBus";

import { createRecordingEventBus } from "../../__tests__/helpers/createRecordingEventBus";
import { DEFAULT_DEBOUNCE_MS } from "../../../../shared/infrastructure/debounce";
import type { LabelDictionary } from "../../../../labelDictionary/domain/LabelDictionary";
import type { ReplayState } from "../../../../story/domain/replay";
import type { IconSet } from "../../../../iconSet/domain/IconTypes";
import { HostEventHub } from "../HostEventHub";
import {
    iconHostEventChannels,
    modelerHostEventChannels,
} from "../hostEventChannels";

/**
 * Unit tier: the hub only talks to an event bus, so it runs over a recording
 * bus that really dispatches. Fake timers are allowed here (ADR TST-2): no
 * real canvas can stall.
 */

type RecordingEventBus = ReturnType<typeof createRecordingEventBus>;

const NO_LABELS: LabelDictionary = { activities: [], workObjects: [] };
const ONE_ACTIVITY: LabelDictionary = {
    activities: [{ label: "signs", originalLabel: "signs" }],
    workObjects: [],
};

const REPLAY_STATE: ReplayState = {
    active: true,
    stepIndex: 0,
    stepCount: 2,
    sequenceNumber: 1,
    hasGroups: false,
    showGroups: false,
};

function asEventBus(bus: RecordingEventBus): EventBus {
    return bus as unknown as EventBus;
}

describe("HostEventHub", () => {
    let bus: RecordingEventBus;
    let labels: LabelDictionary;
    let icons: IconSet;

    function createModelerHub(debounceMs = DEFAULT_DEBOUNCE_MS) {
        return new HostEventHub(
            asEventBus(bus),
            modelerHostEventChannels(() => labels),
            debounceMs,
        );
    }

    function createIconHub() {
        return new HostEventHub(
            asEventBus(bus),
            iconHostEventChannels(() => icons),
            DEFAULT_DEBOUNCE_MS,
        );
    }

    beforeEach(() => {
        vi.useFakeTimers();
        bus = createRecordingEventBus();
        labels = NO_LABELS;
        icons = { actors: {}, workObjects: {} };
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    describe("debounced host events", () => {
        it("collapses a burst of command stack changes into one story.changed", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);

            for (let index = 0; index < 5; index++) {
                bus.fire("commandStack.changed", {});
            }
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS - 1);
            expect(storyChanged).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("collapses icon-set edits and commands into one story.changed after the window", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);

            bus.fire("dst.iconSet.edited", {});
            bus.fire("commandStack.changed", {});
            bus.fire("dst.iconSet.edited", {});
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS - 1);
            expect(storyChanged).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("waits out the window it was given", () => {
            const hub = createModelerHub(25);
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);

            bus.fire("commandStack.changed", {});
            vi.advanceTimersByTime(24);
            expect(storyChanged).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("delivers the last viewbox of a burst as a fresh four-field viewport", () => {
            const hub = createModelerHub();
            const viewportChanged = vi.fn();
            hub.subscribe("viewport.changed", viewportChanged);
            const last = {
                x: 9,
                y: 9,
                width: 90,
                height: 90,
                scale: 2,
                inner: { x: 1 },
                outer: { x: 2 },
            };

            bus.fire("canvas.viewbox.changed", {
                viewbox: { x: 1, y: 1, width: 10, height: 10, scale: 1 },
            });
            bus.fire("canvas.viewbox.changed", { viewbox: last });
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(viewportChanged).toHaveBeenCalledTimes(1);
            const delivered = viewportChanged.mock.calls[0]![0];
            expect(JSON.parse(JSON.stringify(delivered))).toEqual({
                x: 9,
                y: 9,
                width: 90,
                height: 90,
            });
            expect(delivered).not.toBe(last);
        });

        it("collapses a burst of icon set changes into one icons.changed with the current icons", () => {
            const hub = createIconHub();
            const iconsChanged = vi.fn();
            hub.subscribe("icons.changed", iconsChanged);

            bus.fire("dst.config.changed", {});
            icons = { actors: { Robot: "<svg/>" }, workObjects: {} };
            bus.fire("dst.config.changed", {});
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(iconsChanged).toHaveBeenCalledTimes(1);
            expect(iconsChanged).toHaveBeenCalledWith({
                actors: { Robot: "<svg/>" },
                workObjects: {},
            });
        });

        it("delivers nothing after unsubscribe, even mid-window", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);

            bus.fire("commandStack.changed", {});
            hub.unsubscribe("story.changed", storyChanged);
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(storyChanged).not.toHaveBeenCalled();
            expect(bus.listenerCount()).toBe(0);
        });
    });

    describe("synchronous host events", () => {
        it("delivers import.repaired at once, with only the ids of the removed connections", () => {
            const hub = createModelerHub();
            const importRepaired = vi.fn();
            hub.subscribe("import.repaired", importRepaired);

            bus.fire("dst.import.repaired", {
                removedConnections: [
                    { id: "connection_1", type: "domainStory:activity" },
                    { id: "connection_2", type: "domainStory:activity" },
                ],
            });

            expect(importRepaired).toHaveBeenCalledWith({
                removedConnectionIds: ["connection_1", "connection_2"],
            });
        });

        it("projects color-picker requests and closings at once", () => {
            const hub = createModelerHub();
            const requested = vi.fn();
            const closed = vi.fn();
            hub.subscribe("colorPicker.requested", requested);
            hub.subscribe("colorPicker.closed", closed);

            bus.fire("dst.colorPicker.requested", {
                requestId: "request-1",
                elementIds: ["Actor_1"],
                color: "#000000",
            });
            bus.fire("dst.colorPicker.closed", { requestId: "request-1" });

            expect(requested).toHaveBeenCalledWith({
                requestId: "request-1",
                elementIds: ["Actor_1"],
                color: "#000000",
                anchor: { x: 0, y: 0 },
            });
            expect(closed).toHaveBeenCalledWith({ requestId: "request-1" });
        });

        it("publishes replay.changed to every subscriber as its own copy", () => {
            const hub = createModelerHub();
            const first = vi.fn();
            const second = vi.fn();
            hub.subscribe("replay.changed", first);
            hub.subscribe("replay.changed", second);

            hub.publish("replay.changed", REPLAY_STATE);

            expect(first).toHaveBeenCalledWith(REPLAY_STATE);
            expect(second).toHaveBeenCalledWith(REPLAY_STATE);
            expect(first.mock.calls[0]![0]).not.toBe(REPLAY_STATE);
            expect(first.mock.calls[0]![0]).not.toBe(second.mock.calls[0]![0]);
        });

        it("skips a replay.changed subscriber that an earlier one unsubscribed in the same delivery", () => {
            const hub = createModelerHub();
            const second = vi.fn();
            const first = vi.fn(() =>
                hub.unsubscribe("replay.changed", second),
            );
            hub.subscribe("replay.changed", first);
            hub.subscribe("replay.changed", second);

            hub.publish("replay.changed", REPLAY_STATE);

            expect(first).toHaveBeenCalledTimes(1);
            expect(second).not.toHaveBeenCalled();
        });

        it("reaches a replay.changed subscriber that an earlier one subscribed in the same delivery", () => {
            const hub = createModelerHub();
            const late = vi.fn();
            const first = vi.fn(() => hub.subscribe("replay.changed", late));
            hub.subscribe("replay.changed", first);

            hub.publish("replay.changed", REPLAY_STATE);

            expect(late).toHaveBeenCalledWith(REPLAY_STATE);
        });
    });

    describe("labels.changed", () => {
        it("reports a command only when the label dictionary changed", () => {
            const hub = createModelerHub();
            const labelsChanged = vi.fn();
            hub.subscribe("labels.changed", labelsChanged);

            bus.fire("commandStack.changed", {});
            expect(labelsChanged).not.toHaveBeenCalled();

            labels = ONE_ACTIVITY;
            bus.fire("commandStack.changed", {});
            bus.fire("commandStack.changed", {});

            expect(labelsChanged).toHaveBeenCalledTimes(1);
            expect(labelsChanged).toHaveBeenCalledWith(ONE_ACTIVITY);
        });

        it("always reports a committed import, even with unchanged labels", () => {
            const hub = createModelerHub();
            const labelsChanged = vi.fn();
            hub.subscribe("labels.changed", labelsChanged);

            bus.fire("dst.import.committed", {});

            expect(labelsChanged).toHaveBeenCalledWith(NO_LABELS);
        });
    });

    describe("idempotent subscriptions (ADR API-2)", () => {
        it("ignores a duplicate subscription and keeps the delivery already pending", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);
            bus.fire("commandStack.changed", {});

            hub.subscribe("story.changed", storyChanged);
            // One listener each for commands and icon-set edits (ADR ICO-6).
            expect(bus.listenerCount()).toBe(2);
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it.each([
            // story.changed also listens to icon-set edits (ADR ICO-6).
            ["story.changed", "commandStack.changed", {}, 2],
            ["story.changed", "dst.iconSet.edited", {}, 2],
            [
                "viewport.changed",
                "canvas.viewbox.changed",
                { viewbox: { x: 1, y: 2, width: 3, height: 4 } },
                1,
            ],
            [
                "import.repaired",
                "dst.import.repaired",
                { removedConnections: [{ id: "connection_1" }] },
                1,
            ],
            [
                "colorPicker.requested",
                "dst.colorPicker.requested",
                { requestId: "request-1", elementIds: [], color: "#000000" },
                1,
            ],
            [
                "colorPicker.closed",
                "dst.colorPicker.closed",
                { requestId: "request-1" },
                1,
            ],
        ] as const)(
            "keeps %s idempotent through unsubscribe, resubscribe and destroy, triggered by %s",
            (hostEvent, editorEvent, payload, listeners) => {
                const hub = createModelerHub();
                const callback = vi.fn();
                const deliver = () => {
                    bus.fire(editorEvent, payload);
                    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);
                };

                hub.subscribe(hostEvent, callback);
                hub.subscribe(hostEvent, callback);
                deliver();
                expect(callback).toHaveBeenCalledTimes(1);
                expect(bus.listenerCount()).toBe(listeners);

                hub.unsubscribe(hostEvent, callback);
                deliver();
                expect(callback).toHaveBeenCalledTimes(1);
                expect(bus.listenerCount()).toBe(0);

                hub.subscribe(hostEvent, callback);
                deliver();
                expect(callback).toHaveBeenCalledTimes(2);

                hub.destroy();
                deliver();
                expect(callback).toHaveBeenCalledTimes(2);
            },
        );

        it("keeps one callback's subscriptions to two host events independent", () => {
            const hub = createModelerHub();
            const shared = vi.fn();
            hub.subscribe("story.changed", shared);
            hub.subscribe("viewport.changed", shared);

            hub.unsubscribe("story.changed", shared);
            bus.fire("commandStack.changed", {});
            bus.fire("canvas.viewbox.changed", {
                viewbox: { x: 0, y: 0, width: 1, height: 1 },
            });
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(shared).toHaveBeenCalledTimes(1);
        });

        it("ignores unsubscribing a callback it never saw", () => {
            const hub = createModelerHub();
            hub.subscribe("story.changed", vi.fn());

            hub.unsubscribe("story.changed", vi.fn());

            expect(bus.off).not.toHaveBeenCalled();
            expect(bus.listenerCount()).toBe(2);
        });
    });

    describe("unknown host events (ADR API-2)", () => {
        it("rejects subscribing to a host event it has no channel for", () => {
            const hub = createIconHub();

            expect(() =>
                hub.subscribe("story.changed" as "icons.changed", vi.fn()),
            ).toThrow(new TypeError("Unknown host event: story.changed"));
            expect(bus.listenerCount()).toBe(0);
        });

        it("rejects unsubscribing from a host event it has no channel for", () => {
            const hub = createIconHub();

            expect(() =>
                hub.unsubscribe("iconsChanged" as "icons.changed", vi.fn()),
            ).toThrow(new TypeError("Unknown host event: iconsChanged"));
        });
    });

    describe("error isolation", () => {
        it("reports a throwing host callback and still delivers to the next one", () => {
            const reportError = vi.fn();
            vi.stubGlobal("reportError", reportError);
            const failure = new Error("host failure");
            const hub = createModelerHub();
            const next = vi.fn();
            hub.subscribe("import.repaired", () => {
                throw failure;
            });
            hub.subscribe("import.repaired", next);

            expect(() =>
                bus.fire("dst.import.repaired", { removedConnections: [] }),
            ).not.toThrow();

            expect(reportError).toHaveBeenCalledWith(failure);
            expect(next).toHaveBeenCalledWith({ removedConnectionIds: [] });
        });

        it("reports a throwing debounced callback instead of throwing from the timer", () => {
            const reportError = vi.fn();
            vi.stubGlobal("reportError", reportError);
            const failure = new Error("host failure");
            const hub = createModelerHub();
            hub.subscribe("story.changed", () => {
                throw failure;
            });

            bus.fire("commandStack.changed", {});

            expect(() =>
                vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS),
            ).not.toThrow();
            expect(reportError).toHaveBeenCalledWith(failure);
        });
    });

    describe("a changed editor session (ADR ARC-6)", () => {
        it("moves every subscription to the new session's event bus", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            const importRepaired = vi.fn();
            hub.subscribe("story.changed", storyChanged);
            hub.subscribe("import.repaired", importRepaired);
            const next = createRecordingEventBus();

            hub.sessionChanged(asEventBus(next));
            bus.fire("dst.import.repaired", { removedConnections: [] });
            next.fire("dst.import.repaired", { removedConnections: [] });
            next.fire("commandStack.changed", {});
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(bus.listenerCount()).toBe(0);
            expect(next.listenerCount()).toBe(3);
            expect(importRepaired).toHaveBeenCalledTimes(1);
            expect(storyChanged).toHaveBeenCalledTimes(1);
        });

        it("drops a delivery still pending from the previous session", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);
            bus.fire("commandStack.changed", {});

            hub.sessionChanged(asEventBus(createRecordingEventBus()));
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);

            expect(storyChanged).not.toHaveBeenCalled();
        });

        it("compares labels against the new session's label dictionary", () => {
            const hub = createModelerHub();
            const labelsChanged = vi.fn();
            hub.subscribe("labels.changed", labelsChanged);
            const next = createRecordingEventBus();

            labels = ONE_ACTIVITY;
            hub.sessionChanged(asEventBus(next));
            next.fire("commandStack.changed", {});

            expect(labelsChanged).not.toHaveBeenCalled();
        });

        it("keeps unsubscribing on the new session's event bus", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);
            const next = createRecordingEventBus();
            hub.sessionChanged(asEventBus(next));

            hub.unsubscribe("story.changed", storyChanged);

            expect(next.listenerCount()).toBe(0);
        });
    });

    describe("destroy", () => {
        it("cancels deliveries in flight", () => {
            const hub = createModelerHub();
            const storyChanged = vi.fn();
            const viewportChanged = vi.fn();
            hub.subscribe("story.changed", storyChanged);
            hub.subscribe("viewport.changed", viewportChanged);

            bus.fire("commandStack.changed", {});
            bus.fire("canvas.viewbox.changed", {
                viewbox: { x: 0, y: 0, width: 1, height: 1 },
            });
            hub.destroy();
            vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 10);

            expect(storyChanged).not.toHaveBeenCalled();
            expect(viewportChanged).not.toHaveBeenCalled();
        });

        it("unsubscribes with the very listeners it subscribed", () => {
            const hub = createModelerHub();
            hub.subscribe("story.changed", vi.fn());
            hub.subscribe("viewport.changed", vi.fn());
            hub.subscribe("labels.changed", vi.fn());
            hub.subscribe("import.repaired", vi.fn());
            const subscribed = bus.on.mock.calls;

            hub.destroy();

            // Identity matters: `off` with a different function is a no-op.
            expect(bus.off.mock.calls).toHaveLength(subscribed.length);
            expect(bus.off.mock.calls).toEqual(
                expect.arrayContaining(subscribed),
            );
            expect(bus.listenerCount()).toBe(0);
        });

        it("forgets replay subscribers", () => {
            const hub = createModelerHub();
            const replayChanged = vi.fn();
            hub.subscribe("replay.changed", replayChanged);

            hub.destroy();
            hub.publish("replay.changed", REPLAY_STATE);

            expect(replayChanged).not.toHaveBeenCalled();
        });
    });
});
