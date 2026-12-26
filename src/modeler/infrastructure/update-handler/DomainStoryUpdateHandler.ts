import CommandStack from "diagram-js/lib/command/CommandStack";
import {
    ActivityChangedHandler,
    ActivityDirectionChangedHandler,
} from "./handler/activityUpdateHandler";
import { AlignToOriginHandler } from "./handler/AlignToOriginHandler";
import { ElementColorChangeHandler } from "./handler/elementUpdateHandler";
import { BatchColorChangeHandler } from "./handler/BatchColorChangeHandler";
import { BatchRenameLabelsHandler } from "./handler/BatchRenameLabelsHandler";

export class DomainStoryUpdateHandler {
    static $inject: string[] = ["commandStack"];

    constructor(commandStack: CommandStack) {
        commandStack.registerHandler(
            "activity.changed",
            ActivityChangedHandler,
        );
        commandStack.registerHandler(
            "activity.directionChange",
            ActivityDirectionChangedHandler,
        );

        commandStack.registerHandler(
            "element.colorChange",
            ElementColorChangeHandler,
        );
        commandStack.registerHandler(
            "elements.colorChange",
            BatchColorChangeHandler,
        );
        commandStack.registerHandler(
            "labels.renameBatch",
            BatchRenameLabelsHandler,
        );
        commandStack.registerHandler(
            "story.alignToOrigin",
            AlignToOriginHandler,
        );
    }
}
