import CommandStack from "diagram-js/lib/command";
import DomainStoryModeling from "../modeling";
import DomainStoryPopup from "../popup";
import StoryGraphModule from "../elements/storyGraphModule";
import { AlignToOrigin } from "./AlignToOrigin";
import { DomainStoryUpdateHandler } from "./DomainStoryUpdateHandler";

export default {
    // `DomainStoryPopup` provides `sequenceNumberWriter` for both activity
    // handlers.
    __depends__: [
        DomainStoryModeling,
        DomainStoryPopup,
        StoryGraphModule,
        CommandStack,
    ],
    __init__: ["domainStoryUpdateHandler"],
    domainStoryUpdateHandler: ["type", DomainStoryUpdateHandler],
    alignToOrigin: ["type", AlignToOrigin],
};
