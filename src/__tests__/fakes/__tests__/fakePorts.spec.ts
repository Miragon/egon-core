import { describe, expect, it, vi } from "vitest";

import { aStory } from "../../builders/aStory";
import { FakeIconPort } from "../FakeIconPort";
import { FakeModelerPort } from "../FakeModelerPort";

/**
 * Service specs trust these fakes to behave like the real ports, so their
 * semantics are pinned here (ADR API-2, ADR TST-5).
 */
describe("FakeModelerPort", () => {
    it("subscribes a callback once however often it is added, and one removal is enough", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();

        port.onStoryChanged(callback);
        port.onStoryChanged(callback);
        port.emit("story.changed");
        port.offStoryChanged(callback);
        port.emit("story.changed");

        expect(callback).toHaveBeenCalledOnce();
    });

    it("counts one callback on two events as two subscriptions", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();

        port.onStoryChanged(callback);
        port.onLabelsChanged(callback);

        expect(port.subscriberCount("story.changed")).toBe(1);
        expect(port.subscriberCount("labels.changed")).toBe(1);
    });

    it("rejects an event name outside the closed set", () => {
        const port = new FakeModelerPort();
        const loosePort = port as unknown as { emit(event: string): void };

        expect(() => loosePort.emit("story.chnged")).toThrow(
            new TypeError("Unknown event: story.chnged"),
        );
    });

    it("delivers nothing after it was destroyed", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();
        port.onStoryChanged(callback);

        port.destroy();
        port.emit("story.changed");

        expect(callback).not.toHaveBeenCalled();
        expect(port.destroyCalls).toBe(1);
    });

    it("keeps the subscriptions a caller left behind when it is destroyed", () => {
        const port = new FakeModelerPort();
        port.onColorPickerRequested(vi.fn());

        port.destroy();

        expect(port.subscriberCount("colorPicker.requested")).toBe(1);
    });

    it("rejects a PNG export request key the port does not define", async () => {
        const port = new FakeModelerPort();
        const request = { signal: AbortSignal.abort() } as never;

        await expect(port.exportPNG(request)).rejects.toThrow(
            new TypeError("Unknown PNG export request key: signal"),
        );
    });

    it("keeps the story of a failed import", () => {
        const port = new FakeModelerPort();
        const kept = aStory().titled("kept").actor("alice").toDocument({});
        port.import(kept);
        port.failNext("import", new Error("rejected"));

        expect(() =>
            port.import(aStory().titled("lost").toDocument({})),
        ).toThrow("rejected");
        expect(port.export()).toEqual(kept);
    });

    it("moves the story to the origin when aligning", () => {
        const port = new FakeModelerPort();
        port.import(
            aStory()
                .actor("alice", { at: { x: -50, y: 20 } })
                .workObject("invoice", { at: { x: 150, y: 20 } })
                .activity("alice", "invoice")
                .toDocument({}),
        );

        port.alignToOrigin();

        const [alice, invoice, activity] = port.export().domainStory
            .businessObjects as any[];
        expect([alice.x, alice.y, invoice.x]).toEqual([0, 0, 200]);
        expect(activity.waypoints[0]).toEqual({
            x: 75,
            y: 37.5,
            original: { x: 75, y: 37.5 },
        });
    });
});

describe("FakeIconPort", () => {
    it("replaces the icon set on load but keeps every artwork in the catalog", () => {
        const port = new FakeIconPort();
        port.loadIcons({ name: "first", actors: { Person: "<svg id='p'/>" } });

        port.loadIcons({ workObjects: { Document: "<svg id='d'/>" } });

        expect(port.getIcons()).toEqual({
            actors: {},
            workObjects: { Document: "<svg id='d'/>" },
        });
        expect(port.getIconConfiguration()).toMatchObject({
            name: "first",
            catalog: { Person: "<svg id='p'/>", Document: "<svg id='d'/>" },
        });
    });

    it("refuses an order that is not an exact permutation", () => {
        const port = new FakeIconPort();
        port.loadIcons({ actors: { A: "<svg/>", B: "<svg/>" } });

        expect(() => port.setIconOrder("actor", ["A"])).toThrow(
            "Icon order for actor must be an exact permutation of the selected names",
        );
        expect(() => port.setIconOrder("actor", ["A", "A"])).toThrow(
            "Icon order for actor contains duplicates",
        );
    });

    it("announces a changed icon set once per subscribed callback", () => {
        const port = new FakeIconPort();
        const callback = vi.fn();
        port.onIconsChanged(callback);
        port.onIconsChanged(callback);

        port.addIcon("actor", "Person", "<svg/>");

        expect(callback).toHaveBeenCalledOnce();
        expect(callback).toHaveBeenCalledWith({
            actors: { Person: "<svg/>" },
            workObjects: {},
        });
    });
});
