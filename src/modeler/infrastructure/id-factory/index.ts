import {
    DomainStoryIdFactory,
    ELEMENT_ID_RANDOM_INDEX,
} from "./DomainStoryIdFactory";
import { cryptoRandomIndex } from "./cryptoRandomIndex";

export default {
    __init__: ["domainStoryIdFactory"],
    [ELEMENT_ID_RANDOM_INDEX]: ["value", cryptoRandomIndex],
    domainStoryIdFactory: ["type", DomainStoryIdFactory],
};
