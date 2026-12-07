import { describe, expect, it } from "vitest";

import { DirtyFlagService } from "../DirtyFlagService";

/**
 * Tells listeners whether the story has unsaved changes. The rules are the
 * domain's `DirtyFlag` (ADR ICO-6); this spec covers what the service adds.
 */
describe("DirtyFlagService", () => {
    it("starts clean", () => {
        expect(new DirtyFlagService().dirty).toBe(false);
    });

    it("reports the flag the editor session's changes leave", () => {
        const dirtyFlag = new DirtyFlagService();
        dirtyFlag.iconSetEdited();
        dirtyFlag.historyChanged(true);

        dirtyFlag.historyChanged(false);
        expect(dirtyFlag.dirty).toBe(true);

        dirtyFlag.makeClean();
        expect(dirtyFlag.dirty).toBe(false);

        dirtyFlag.makeDirty();
        expect(dirtyFlag.dirty).toBe(true);
    });

    it("notifies a listener at once and then once per change of the flag", () => {
        const dirtyFlag = new DirtyFlagService();
        const seen: boolean[] = [];
        dirtyFlag.onDirtyChange((dirty) => seen.push(dirty));

        dirtyFlag.iconSetEdited();
        dirtyFlag.historyChanged(true);
        dirtyFlag.historyChanged(false);
        dirtyFlag.makeClean();
        dirtyFlag.makeDirty();
        dirtyFlag.historyChanged(false);

        expect(seen).toEqual([false, true, false, true, false]);
    });

    it("restores the flag a story drawn again had before, and notifies its change (ADR ARC-8)", () => {
        const dirtyFlag = new DirtyFlagService();
        const seen: boolean[] = [];
        dirtyFlag.onDirtyChange((dirty) => seen.push(dirty));

        dirtyFlag.restore(true);
        dirtyFlag.historyChanged(false);
        dirtyFlag.restore(false);

        expect(seen).toEqual([false, true, false]);
    });

    it("stops notifying a listener that unsubscribed", () => {
        const dirtyFlag = new DirtyFlagService();
        const seen: boolean[] = [];
        const unsubscribe = dirtyFlag.onDirtyChange((dirty) =>
            seen.push(dirty),
        );

        unsubscribe();
        dirtyFlag.makeDirty();

        expect(seen).toEqual([false]);
    });
});
