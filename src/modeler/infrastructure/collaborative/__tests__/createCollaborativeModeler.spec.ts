import { describe, expect, expectTypeOf, it } from "vitest";

import {
    createCollaborativeModeler,
    createCollaborativeViewer,
    type CollaborativeClientWithExtensions,
} from "../createCollaborativeModeler";
import type { CollaborativeExtensions } from "../../../service/CollaborativeExtensions";

/**
 * Unit tier: a client that is never attached mounts no canvas, so its surface
 * is read without one (ADR TST-2).
 */

const PICKED_METHODS = [
    "addIcon",
    "exportPNG",
    "exportSVG",
    "getIconConfiguration",
    "getIcons",
    "getLabelDictionary",
    "getReplayState",
    "hasIcon",
    "loadIcons",
    "nextReplayStep",
    "previousReplayStep",
    "removeIcon",
    "renameLabels",
    "seekReplayStep",
    "setIconOrder",
    "setReplayShowGroups",
    "startReplay",
    "stopReplay",
] as const;

describe("the extensions of a collaborative client (ADR API-4)", () => {
    it("offer exactly the picked methods of EgonClient, and no import, export, on, off or destroy", () => {
        const { extensions } = createCollaborativeModeler();

        expect(Object.keys(extensions).sort()).toEqual([...PICKED_METHODS]);
        for (const name of ["import", "export", "on", "off", "destroy"]) {
            expect(name in extensions).toBe(false);
        }
    });

    it("are typed as exactly that pick", () => {
        expectTypeOf<keyof CollaborativeExtensions>().toEqualTypeOf<
            (typeof PICKED_METHODS)[number]
        >();
        expectTypeOf<
            CollaborativeClientWithExtensions["extensions"]
        >().toEqualTypeOf<CollaborativeExtensions>();
    });
});

describe("the viewer (ADR API-4)", () => {
    it("is the same client but for its meta and its lock", () => {
        const viewer = createCollaborativeViewer();
        const editor = createCollaborativeModeler();

        expect(viewer.meta).toEqual({ ...editor.meta, editable: false });
        expect(viewer.isReadOnly()).toBe(true);
        expect(editor.isReadOnly()).toBe(false);
        expectTypeOf(viewer).toEqualTypeOf(editor);
    });

    it("takes the options of the editor and none it could not", () => {
        expectTypeOf(createCollaborativeViewer).parameters.toEqualTypeOf<
            Parameters<typeof createCollaborativeModeler>
        >();
    });
});
