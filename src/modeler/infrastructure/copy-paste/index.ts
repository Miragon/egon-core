import CopyPasteModule from "diagram-js/lib/features/copy-paste";

import IconDictionaryService from "../../../iconSet/service";
import DomainStoryModeling from "../modeling";
import StoryGraphModule from "../elements/storyGraphModule";
import { CutKeepingGroupMembers } from "./CutKeepingGroupMembers";
import { DomainStoryCopyPaste } from "./DomainStoryCopyPaste";

export default {
    __depends__: [
        CopyPasteModule,
        DomainStoryModeling,
        StoryGraphModule,
        IconDictionaryService,
    ],
    __init__: ["domainStoryCopyPaste"],
    copyPaste: ["type", CutKeepingGroupMembers],
    domainStoryCopyPaste: ["type", DomainStoryCopyPaste],
};
