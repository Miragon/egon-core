import DomainStoryModeling from "../modeling";
import StoryGraphModule from "../elements/storyGraphModule";
import { DomainStoryActivityNumbering } from "./DomainStoryActivityNumbering";
import { DomainStoryPopupService } from "./DomainStoryPopupService";
import { SequenceNumberWriter } from "./SequenceNumberWriter";

export default {
    __depends__: [DomainStoryModeling, StoryGraphModule],
    __init__: ["domainStoryActivityNumbering", "domainStoryNumberingUi"],
    sequenceNumberWriter: ["type", SequenceNumberWriter],
    // `__init__` is required, not optional: a CommandInterceptor only registers
    // its listeners in the constructor, and nothing injects it.
    domainStoryActivityNumbering: ["type", DomainStoryActivityNumbering],
    domainStoryNumberingUi: ["type", DomainStoryPopupService],
};
