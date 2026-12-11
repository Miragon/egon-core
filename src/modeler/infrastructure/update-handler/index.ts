import CommandStack from "diagram-js/lib/command";
import DomainStoryModeling from "../modeling";
import DomainStoryPopup from "../popup";
import ElementRegistryService from "../../service";
import { DomainStoryUpdateHandler } from "./DomainStoryUpdateHandler";

export default {
    // `DomainStoryPopup` provides `sequenceNumberWriter` for both activity
    // handlers.
    __depends__: [
        DomainStoryModeling,
        DomainStoryPopup,
        ElementRegistryService,
        CommandStack,
    ],
    __init__: ["domainStoryUpdateHandler"],
    domainStoryUpdateHandler: ["type", DomainStoryUpdateHandler],
};
