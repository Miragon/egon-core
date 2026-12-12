import CroppingConnectionDocking from "diagram-js/lib/layout/CroppingConnectionDocking";
import DomainStoryModeling from "../modeling";
import StoryGraphModule from "../elements/storyGraphModule";
import { DomainStoryUpdater } from "./DomainStoryUpdater";

export default {
    __depends__: [DomainStoryModeling, StoryGraphModule],
    __init__: ["domainStoryUpdater"],
    domainStoryUpdater: ["type", DomainStoryUpdater],
    connectionDocking: ["type", CroppingConnectionDocking],
};
