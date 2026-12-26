import PreviewSupportModule from "diagram-js/lib/features/preview-support";

import { MarkerSafePreviewSupport } from "./MarkerSafePreviewSupport";

/**
 * diagram-js's previews with the `previewSupport` service replaced. didi
 * registers a dependency before the module that names it, so this
 * registration wins over diagram-js's own.
 */
export default {
    __depends__: [PreviewSupportModule],
    previewSupport: ["type", MarkerSafePreviewSupport],
};
