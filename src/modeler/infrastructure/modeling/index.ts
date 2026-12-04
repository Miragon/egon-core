import ModelingModule from "diagram-js/lib/features/modeling";

import DomainStoryRules from "../rules";
import { DomainStoryModeling } from "./DomainStoryModeling";
import { GroupMemberKeeping } from "./GroupMemberKeeping";

export default {
    __depends__: [DomainStoryRules, ModelingModule],
    __init__: ["domainStoryGroupMemberKeeping"],
    modeling: ["type", DomainStoryModeling],
    domainStoryGroupMemberKeeping: ["type", GroupMemberKeeping],
};
