import CopyPasteModule from "diagram-js/lib/features/copy-paste";

import { CutKeepingGroupMembers } from "./CutKeepingGroupMembers";
import { DomainStoryCopyPaste } from "./DomainStoryCopyPaste";
import { DomainStoryPropertyCopy } from "./DomainStoryPropertyCopy";
import { StoryScopedClipboard } from "./StoryScopedClipboard";

export default {
    __depends__: [CopyPasteModule],
    __init__: [
        "domainStoryCopyPaste",
        "domainStoryPropertyCopy",
        "domainStoryScopedClipboard",
    ],
    copyPaste: ["type", CutKeepingGroupMembers],
    domainStoryCopyPaste: ["type", DomainStoryCopyPaste],
    domainStoryPropertyCopy: ["type", DomainStoryPropertyCopy],
    domainStoryScopedClipboard: ["type", StoryScopedClipboard],
};
