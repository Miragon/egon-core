import BendpointsModule from "diagram-js/lib/features/bendpoints";

import EditorReadOnlyModule from "../read-only/editorReadOnlyModule";
import { BendpointHandles } from "./BendpointHandles";

/**
 * diagram-js's bendpoints with the `bendpoints` service replaced
 * (ADR ARC-11). didi registers a dependency before the module that names
 * it, so this registration wins over diagram-js's own.
 */
export default {
    __depends__: [BendpointsModule, EditorReadOnlyModule],
    bendpoints: ["type", BendpointHandles],
};
