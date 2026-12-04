import { describe, expect, it } from "vitest";

import { DirtyFlagService } from "../DirtyFlagService";

/**
 * Whether the story has unsaved changes: commands on the undo history, or an
 * icon-set edit, which changes the story document without a command
 * (ADR ICO-6).
 */
describe("DirtyFlagService", () => {
    it("starts clean", () => {
        expect(new DirtyFlagService().dirty).toBe(false);
    });

    it("is dirty while the undo history holds a command, and clean once it holds none", () => {
        const dirtyFlag = new DirtyFlagService();

        dirtyFlag.historyChanged(true);
        expect(dirtyFlag.dirty).toBe(true);

        dirtyFlag.historyChanged(false);
        expect(dirtyFlag.dirty).toBe(false);
    });

    it("is dirty after an icon-set edit", () => {
        const dirtyFlag = new DirtyFlagService();

        dirtyFlag.iconSetEdited();

        expect(dirtyFlag.dirty).toBe(true);
    });

    it("stays dirty after an icon-set edit when undo empties the history, because the edit is not on it", () => {
        const dirtyFlag = new DirtyFlagService();
        dirtyFlag.iconSetEdited();
        dirtyFlag.historyChanged(true);

        dirtyFlag.historyChanged(false);

        expect(dirtyFlag.dirty).toBe(true);
    });

    it("forgets an icon-set edit when made clean", () => {
        const dirtyFlag = new DirtyFlagService();
        dirtyFlag.iconSetEdited();

        dirtyFlag.makeClean();
        dirtyFlag.historyChanged(false);

        expect(dirtyFlag.dirty).toBe(false);
    });

    it("notifies a listener once per change of the flag", () => {
        const dirtyFlag = new DirtyFlagService();
        const seen: boolean[] = [];
        dirtyFlag.onDirtyChange((dirty) => seen.push(dirty));

        dirtyFlag.iconSetEdited();
        dirtyFlag.historyChanged(true);
        dirtyFlag.historyChanged(false);
        dirtyFlag.makeClean();

        expect(seen).toEqual([false, true, false]);
    });
});
