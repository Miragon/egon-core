import EventBus from "diagram-js/lib/core/EventBus";
import CommandHandler from "diagram-js/lib/command/CommandHandler";
import { CommandContext } from "diagram-js/lib/command/CommandStack";
import { Element, ElementLike } from "diagram-js/lib/model/Types";
import { isAnnotation } from "../../../../story/domain/elementPredicates";

export class ElementColorChangeHandler implements CommandHandler {
    static $inject: string[] = ["eventBus"];

    constructor(private readonly eventBus: EventBus) {}

    preExecute(context: CommandContext) {
        context.oldColor = context.businessObject.pickedColor;

        if (isAnnotation(context.businessObject)) {
            const connection = context.element.incoming[0];
            context.annotationConnection = connection;
            context.oldAnnotationConnectionColor =
                connection?.businessObject.pickedColor;
        }
    }

    execute(context: CommandContext): ElementLike[] {
        const semantic = context.businessObject;
        const element: Element = context.element;

        if (context.annotationConnection) {
            context.annotationConnection.businessObject.pickedColor =
                context.newColor;
            this.eventBus.fire("element.changed", {
                element: context.annotationConnection,
            });
        }

        semantic.pickedColor = context.newColor;

        this.eventBus.fire("element.changed", { element });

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

        if (context.annotationConnection) {
            context.annotationConnection.businessObject.pickedColor =
                context.oldAnnotationConnectionColor;
            this.eventBus.fire("element.changed", {
                element: context.annotationConnection,
            });
        }

        semantic.pickedColor = context.oldColor;

        this.eventBus.fire("element.changed", { element });

        return [
            {
                id: element.id,
                businessObject: semantic,
            },
        ];
    }
}
