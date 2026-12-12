import CopyPasteModule from "diagram-js/lib/features/copy-paste";

import DomainStoryModeling from "../modeling";
import StoryGraphModule from "../elements/storyGraphModule";
import { CutKeepingGroupMembers } from "./CutKeepingGroupMembers";
import { DomainStoryCopyPaste } from "./DomainStoryCopyPaste";
import { StoryScopedClipboard } from "./StoryScopedClipboard";

export default {
    __depends__: [CopyPasteModule, DomainStoryModeling, StoryGraphModule],
    __init__: ["domainStoryCopyPaste", "domainStoryScopedClipboard"],
    copyPaste: ["type", CutKeepingGroupMembers],
    domainStoryCopyPaste: ["type", DomainStoryCopyPaste],
    domainStoryScopedClipboard: ["type", StoryScopedClipboard],
};
