import { describe, expect, it } from "vitest";

import { ImportReports } from "../ImportReports";

/**
 * Unit tier: the rule on what a collaborative client hears while an import
 * runs touches no canvas (ADR TST-2). What a real import makes the canvas
 * tell it is covered by the browser spec of the collaborative engine.
 */

function setup() {
    const reports = new ImportReports();
    const heard: string[] = [];
    reports.onStoryChanged(() => heard.push("story"));
    reports.onSelectionChanged(() => heard.push("selection"));
    reports.onGestureChanged((running) => heard.push(`gesture ${running}`));
    /** An import that does `drawing` before it has drawn the story. */
    const importStory = (drawing: () => void = () => {}): void =>
        reports.during(() => {
            drawing();
            heard.push("drawn");
        });
    return { reports, heard, importStory };
}

describe("outside an import", () => {
    it("reports each change where it happens", () => {
        const { reports, heard } = setup();

        reports.gestureChanged(true);
        reports.selectionChanged();
        reports.storyChanged();
        reports.gestureChanged(false);

        expect(heard).toEqual([
            "gesture true",
            "selection",
            "story",
            "gesture false",
        ]);
    });

    it("reports a replaced session as an emptied selection, and first as the end of a gesture held on it", () => {
        const { reports, heard } = setup();

        reports.sessionReplaced({ gestureWasRunning: false });
        reports.sessionReplaced({ gestureWasRunning: true });

        expect(heard).toEqual(["selection", "gesture false", "selection"]);
    });
});

describe("during an import", () => {
    it("reports no change of the story, neither then nor afterwards", () => {
        const { reports, heard, importStory } = setup();

        importStory(() => reports.storyChanged());

        expect(heard).toEqual(["drawn"]);
    });

    it("reports a change of the story made after it", () => {
        const { reports, heard, importStory } = setup();
        importStory();

        reports.storyChanged();

        expect(heard).toEqual(["drawn", "story"]);
    });

    it("reports a changed selection once, when it has drawn", () => {
        const { reports, heard, importStory } = setup();

        importStory(() => {
            reports.selectionChanged();
            reports.selectionChanged();
        });

        expect(heard).toEqual(["drawn", "selection"]);
    });

    it("reports nothing when nothing changed", () => {
        const { heard, importStory } = setup();

        importStory();

        expect(heard).toEqual(["drawn"]);
    });

    it("reports the gesture it cancels at once, and the emptied selection when it has drawn", () => {
        const { reports, heard, importStory } = setup();

        importStory(() => {
            reports.gestureChanged(false);
            reports.selectionChanged();
        });

        expect(heard).toEqual(["gesture false", "drawn", "selection"]);
    });

    it("reports the end of a gesture held on a replaced session when it has drawn, before the selection", () => {
        const { reports, heard, importStory } = setup();

        importStory(() => {
            reports.selectionChanged();
            reports.sessionReplaced({ gestureWasRunning: true });
        });

        expect(heard).toEqual(["drawn", "gesture false", "selection"]);
    });

    it("reports what waited and passes the failure on when it throws", () => {
        const { reports, heard } = setup();
        const failure = new Error("not a story");

        expect(() =>
            reports.during(() => {
                reports.selectionChanged();
                throw failure;
            }),
        ).toThrow(failure);
        reports.storyChanged();

        expect(heard).toEqual(["selection", "story"]);
    });

    it("returns what the import returns", () => {
        const { reports } = setup();

        expect(reports.during(() => "4.0.0")).toBe("4.0.0");
    });
});

describe("a listener of what waited", () => {
    it("may import again, whose reports come once it has drawn", () => {
        const { reports, heard, importStory } = setup();
        let importsAgain = true;
        reports.onSelectionChanged(() => {
            if (importsAgain) {
                importsAgain = false;
                importStory(() => reports.selectionChanged());
            }
        });

        importStory(() => reports.selectionChanged());
        reports.storyChanged();

        expect(heard).toEqual([
            "drawn",
            "selection",
            "drawn",
            "selection",
            "story",
        ]);
    });

    it("may close, after which nothing is reported any more", () => {
        const { reports, heard, importStory } = setup();
        reports.onGestureChanged(() => reports.close());

        importStory(() => reports.sessionReplaced({ gestureWasRunning: true }));
        reports.selectionChanged();
        reports.gestureChanged(true);
        reports.storyChanged();

        expect(heard).toEqual(["drawn", "gesture false"]);
    });

    it("hears no change of the story it makes, as the import has not returned", () => {
        const { reports, heard, importStory } = setup();
        reports.onSelectionChanged(() => reports.storyChanged());

        importStory(() => reports.selectionChanged());

        expect(heard).toEqual(["drawn", "selection"]);
    });
});

describe("an unsubscribed listener", () => {
    it("hears nothing any more", () => {
        const reports = new ImportReports();
        const heard: string[] = [];
        const unsubscribes = [
            reports.onStoryChanged(() => heard.push("story")),
            reports.onSelectionChanged(() => heard.push("selection")),
            reports.onGestureChanged(() => heard.push("gesture")),
        ];

        unsubscribes.forEach((unsubscribe) => unsubscribe());
        reports.storyChanged();
        reports.selectionChanged();
        reports.gestureChanged(true);

        expect(heard).toEqual([]);
    });
});
