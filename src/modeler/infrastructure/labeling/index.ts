import ResizeModule from "diagram-js/lib/features/resize";
import DirectEditingModule from "diagram-js-direct-editing";
import CommandStack from "diagram-js/lib/command";

import DomainStoryModeling from "../modeling";
import DomainStoryTextRenderer from "../text-renderer";
import LabelDictionaryService from "../../../labelDictionary/service";

import { DomainStoryLabelEditingProvider } from "./DomainStoryLabelEditingProvider";
import { DomainStoryLabelEditingPreview } from "./DomainStoryLabelEditingPreview";
import { CommandStackLabelRenamer } from "./CommandStackLabelRenamer";

export default {
    __depends__: [
        DomainStoryModeling,
        DomainStoryTextRenderer,
        LabelDictionaryService,
        DirectEditingModule,
        ResizeModule,
        CommandStack,
    ],
    __init__: [
        "domainStoryLabelEditingProvider",
        "domainStoryLabelEditingPreview",
    ],
    domainStoryLabelEditingProvider: ["type", DomainStoryLabelEditingProvider],
    domainStoryLabelEditingPreview: ["type", DomainStoryLabelEditingPreview],
    domainStoryLabelRenamer: ["type", CommandStackLabelRenamer],
};
