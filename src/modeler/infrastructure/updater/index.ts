import CroppingConnectionDocking from "diagram-js/lib/layout/CroppingConnectionDocking";
import DomainStoryElementSnapshots from "../elements";
import { DomainStoryUpdater } from "./DomainStoryUpdater";

export default {
    __depends__: [DomainStoryElementSnapshots],
    __init__: ["domainStoryUpdater"],
    domainStoryUpdater: ["type", DomainStoryUpdater],
    connectionDocking: ["type", CroppingConnectionDocking],
};
