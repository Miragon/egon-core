import EventBus from "diagram-js/lib/core/EventBus";
import CommandHandler from "diagram-js/lib/command/CommandHandler";
import { CommandContext } from "diagram-js/lib/command/CommandStack";
import { Connection, Element, ElementLike } from "diagram-js/lib/model/Types";
import { colorIncludesIncomingConnection } from "../../../../story/domain/color";
import { fireBusEvent } from "../../../../shared/infrastructure/eventBusListeners";

/** A connection the recolor reaches, with the color to bring back on undo. */
interface RecoloredConnection {
    readonly connection: Connection;
    readonly oldColor: string | undefined;
}

export class ElementColorChangeHandler implements CommandHandler {
    static $inject: string[] = ["eventBus"];

    constructor(private readonly eventBus: EventBus) {}

    preExecute(context: CommandContext) {
        context.oldColor = context.businessObject.pickedColor;

        const connections: Connection[] = colorIncludesIncomingConnection(
            context.businessObject.type,
        )
            ? context.element.incoming
            : [];
        context.recoloredConnections = connections.map(
            (connection): RecoloredConnection => ({
                connection,
                oldColor: connection.businessObject.pickedColor,
            }),
        );
    }

    execute(context: CommandContext): ElementLike[] {
        const semantic = context.businessObject;
        const element: Element = context.element;

        for (const {
            connection,
        } of context.recoloredConnections as RecoloredConnection[]) {
            connection.businessObject.pickedColor = context.newColor;
            fireBusEvent(this.eventBus, "element.changed", {
                element: connection,
            });
        }

        semantic.pickedColor = context.newColor;

        fireBusEvent(this.eventBus, "element.changed", { element });

        return [
            {
                id: element.id,
                businessObject: semantic,
            },
        ];
    }

    revert(context: CommandContext): ElementLike[] {
        const semantic = context.businessObject;
        const element: Element = context.element;

        for (const {
            connection,
            oldColor,
        } of context.recoloredConnections as RecoloredConnection[]) {
            connection.businessObject.pickedColor = oldColor;
            fireBusEvent(this.eventBus, "element.changed", {
                element: connection,
            });
        }

        semantic.pickedColor = context.oldColor;

        fireBusEvent(this.eventBus, "element.changed", { element });

        return [
            {
                id: element.id,
                businessObject: semantic,
            },
        ];
    }
}
