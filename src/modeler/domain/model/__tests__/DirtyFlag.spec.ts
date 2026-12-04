import { describe, expect, it } from "vitest";

import { DirtyFlag } from "../DirtyFlag";

/**
 * Whether the story changed since the editor session began: commands on the
 * undo history, or an icon-set edit, which changes the story document without
 * a command (ADR ICO-6, ADR ARC-4).
 */
describe("the dirty flag of an editor session", () => {
    it("starts clean", () => {
        expect(new DirtyFlag().dirty).toBe(false);
    });

    it("is dirty while the undo history holds a command, and clean once it holds none", () => {
        const flag = new DirtyFlag();

        flag.historyChanged(true);
        expect(flag.dirty).toBe(true);

        flag.historyChanged(false);
        expect(flag.dirty).toBe(false);
    });

    it("is dirty after an icon-set edit", () => {
        const flag = new DirtyFlag();

        flag.iconSetEdited();

        expect(flag.dirty).toBe(true);
    });

    it("stays dirty after an icon-set edit when undo empties the history, because the edit is not on it", () => {
        const flag = new DirtyFlag();
        flag.iconSetEdited();
        flag.historyChanged(true);

        flag.historyChanged(false);

        expect(flag.dirty).toBe(true);
    });

    it("is dirty when marked dirty, until the history next reports no command", () => {
        const flag = new DirtyFlag();

        flag.markDirty();
        expect(flag.dirty).toBe(true);

        flag.historyChanged(false);
        expect(flag.dirty).toBe(false);
    });

    it("forgets an icon-set edit when marked clean", () => {
        const flag = new DirtyFlag();
        flag.iconSetEdited();

        flag.markClean();
        expect(flag.dirty).toBe(false);

        flag.historyChanged(false);
        expect(flag.dirty).toBe(false);
    });

    it("counts an icon-set edit made after it was marked clean", () => {
        const flag = new DirtyFlag();
        flag.markClean();
        flag.iconSetEdited();

        flag.historyChanged(false);

        expect(flag.dirty).toBe(true);
    });
});
