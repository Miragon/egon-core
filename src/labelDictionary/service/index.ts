import IconDictionaryService from "../../iconSet/service";
import { LabelDictionaryService } from "./LabelDictionaryService";

export { LabelDictionaryService } from "./LabelDictionaryService";

export default {
    __depends__: [IconDictionaryService],
    __init__: ["domainStoryLabelDictionaryService"],
    domainStoryLabelDictionaryService: ["type", LabelDictionaryService],
};
