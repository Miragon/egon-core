import CommandStack from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";

import { DirtyFlagService } from "../../service/DirtyFlagService";
import { onEditorEvent } from "../events/editorEvents";

/**
 * Derives the host's "unsaved changes" flag from the command stack and from
 * icon-set edits, which change the story document without a command
 * (ADR ICO-6). Lives outside `DirtyFlagService` so that service stays free
 * of diagram-js.
 *
 * Known limitation: "clean" means "nothing changed since the editor session
 * began", not "matches the last save"; the public API has no way for a
 * host to set a save marker.
 */
export class DomainStoryDirtyFlagUpdater {
    static $inject: string[] = [
        "eventBus",
        "commandStack",
        "domainStoryDirtyFlagService",
    ];

    constructor(
        eventBus: EventBus,
        commandStack: CommandStack,
        dirtyFlagService: DirtyFlagService,
    ) {
        onEditorEvent(eventBus, "commandStack.changed", () =>
            dirtyFlagService.historyChanged(commandStack.canUndo()),
        );
        onEditorEvent(eventBus, "dst.iconSet.edited", () =>
            dirtyFlagService.iconSetEdited(),
        );

        // CommandStack clears itself silently on `diagram.clear`, so no
        // `commandStack.changed` follows.
        eventBus.on("diagram.clear", () => dirtyFlagService.makeClean());
    }
}
