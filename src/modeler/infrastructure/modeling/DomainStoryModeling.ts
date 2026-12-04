import Modeling, {
    ModelingHints,
} from "diagram-js/lib/features/modeling/Modeling";

import EventBus from "diagram-js/lib/core/EventBus";
import ElementFactory from "diagram-js/lib/core/ElementFactory";
import CommandStack from "diagram-js/lib/command/CommandStack";
import { Element, Shape } from "diagram-js/lib/model/Types";
import { Rect } from "diagram-js/lib/util/Types";

import { changesLabel } from "../../../story/domain/labelEdit";
import { getLabel } from "../labeling/utils";

export class DomainStoryModeling extends Modeling {
    // No `domainStoryRules` token: `$inject` is positional and the constructor
    // takes three. The rules come in via `__depends__` and `__init__`.
    static override $inject: string[] = [
        "eventBus",
        "elementFactory",
        "commandStack",
    ];

    constructor(
        eventBus: EventBus,
        elementFactory: ElementFactory,
        private readonly commandStack: CommandStack,
    ) {
        super(eventBus, elementFactory, commandStack);
    }

    override replaceShape(
        oldShape: Shape,
        newData: Partial<Shape>,
        hints: ModelingHints,
    ): Shape {
        const context = {
            oldShape,
            newData,
            hints: hints || {},
        };

        this.commandStack.execute("shape.replace", context);

        // @ts-expect-error context will be altered
        return context.newShape;
    }

    /**
     * Compares with the element's own label field, which is `text` for an
     * annotation. An unchanged label runs no command (ADR EDT-5).
     */
    updateLabel(element: Element, newLabel: string, newBounds?: Rect) {
        const shape = element as Shape;
        const current = {
            label: getLabel(element) ?? "",
            box: {
                x: shape.x,
                y: shape.y,
                width: shape.width,
                height: shape.height,
            },
        };
        const edit = newBounds
            ? { label: newLabel, box: newBounds }
            : { label: newLabel };
        if (changesLabel(current, edit)) {
            this.commandStack.execute("element.updateLabel", {
                element: element,
                newLabel: newLabel,
                newBounds: newBounds,
            });
        }
    }
}
