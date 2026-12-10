import CopyPasteModule from "diagram-js/lib/features/copy-paste";

import { CutKeepingGroupMembers } from "./CutKeepingGroupMembers";
import { DomainStoryCopyPaste } from "./DomainStoryCopyPaste";
import { StoryScopedClipboard } from "./StoryScopedClipboard";

export default {
    __depends__: [CopyPasteModule],
    __init__: ["domainStoryCopyPaste", "domainStoryScopedClipboard"],
    copyPaste: ["type", CutKeepingGroupMembers],
    domainStoryCopyPaste: ["type", DomainStoryCopyPaste],
    domainStoryScopedClipboard: ["type", StoryScopedClipboard],
};
