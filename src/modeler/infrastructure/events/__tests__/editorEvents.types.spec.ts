import { describe, expectTypeOf, it } from "vitest";

import type { CompletingEventName } from "../../../../shared/infrastructure/busEvents";
import type { EditorEventMap } from "../editorEvents";

// The checks run in `yarn typecheck`; at runtime expectTypeOf is a no-op.
describe("the editor events", () => {
    it("every EditorEventMap key is completing", () => {
        expectTypeOf<keyof EditorEventMap>().toExtend<CompletingEventName>();
    });
});
