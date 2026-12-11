import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";
import EventBus from "diagram-js/lib/core/EventBus";

import { ElementRegistryService } from "../../service/ElementRegistryService";
import { ActivitySequence } from "../../../story/domain/activitySequence";
import { SequenceNumberWriter } from "./SequenceNumberWriter";

/**
 * `connection.reconnect` also covers "change type", whose replace re-points
 * attached connections through nested reconnects, and `connection.create`
 * covers paste. `activity.directionChange` is absent because its handler asks
 * the sequence itself.
 */
const SOURCE_CHANGING_COMMANDS = ["connection.create", "connection.reconnect"];

/**
 * Asks `ActivitySequence` which sequence numbers a changed source leads to,
 * inside the command that changed it, so undo sees the write. An interceptor
 * because the handlers it extends belong to diagram-js.
 */
export class DomainStoryActivityNumbering extends CommandInterceptor {
    static override $inject: string[] = [
        "eventBus",
        "domainStoryElementRegistryService",
        "sequenceNumberWriter",
    ];

    constructor(
        eventBus: EventBus,
        elementRegistryService: ElementRegistryService,
        writer: SequenceNumberWriter,
    ) {
        super(eventBus);

        // `executed`, not `preExecute`: the snapshot must show the new source,
        // and redo re-fires `executed` but never `preExecute`.
        this.executed(SOURCE_CHANGING_COMMANDS, (event: any) => {
            const connection = event.context.connection;
            writer.apply(event.context, connection, () =>
                new ActivitySequence(
                    elementRegistryService.sequencedActivities(),
                ).changesFor({
                    type: "sourceChanged",
                    activityId: connection.id,
                }),
            );
        });

        this.reverted(SOURCE_CHANGING_COMMANDS, (event: any) =>
            writer.revert(event.context),
        );
    }
}
