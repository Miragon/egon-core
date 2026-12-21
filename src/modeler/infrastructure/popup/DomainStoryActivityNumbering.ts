import { QuietCommandInterceptor } from "../../../shared/infrastructure/eventBusListeners";
import EventBus from "diagram-js/lib/core/EventBus";

import {
    ActivitySequence,
    sequencedActivitiesOf,
} from "../../../story/domain/activitySequence";
import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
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
export class DomainStoryActivityNumbering extends QuietCommandInterceptor {
    static override $inject: string[] = [
        "eventBus",
        "domainStoryGraph",
        "sequenceNumberWriter",
    ];

    constructor(
        eventBus: EventBus,
        storyGraph: StoryGraphPort,
        writer: SequenceNumberWriter,
    ) {
        super(eventBus);

        // `executed`, not `preExecute`: the snapshot must show the new source,
        // and redo re-fires `executed` but never `preExecute`.
        this.executed(SOURCE_CHANGING_COMMANDS, (event: any) => {
            const connection = event.context.connection;
            writer.apply(event.context, connection, () =>
                new ActivitySequence(
                    sequencedActivitiesOf(storyGraph.storyGraph()),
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
