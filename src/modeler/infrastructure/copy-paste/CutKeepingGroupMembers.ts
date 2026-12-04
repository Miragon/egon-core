import CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementFactory from "diagram-js/lib/core/ElementFactory";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type Create from "diagram-js/lib/features/create/Create";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type Mouse from "diagram-js/lib/features/mouse/Mouse";
import type Rules from "diagram-js/lib/features/rules/Rules";
import type { Element } from "diagram-js/lib/model/Types";
import type { Tree } from "diagram-js/lib/features/copy-paste/CopyPaste";

/**
 * Cut puts exactly what it removes on the clipboard. A cut group keeps the
 * members that were not selected (ADR EDT-6), so they must not be copied
 * with it, or a paste would draw them twice. Copy and duplicate still take a
 * group with its members, because they remove nothing.
 */
export class CutKeepingGroupMembers extends CopyPaste {
    static override $inject: string[] = [
        "canvas",
        "create",
        "clipboard",
        "elementFactory",
        "eventBus",
        "modeling",
        "mouse",
        "rules",
    ];

    /** The elements being cut, only while a cut builds its clipboard tree. */
    private cutElements: ReadonlySet<Element> | undefined;

    constructor(
        canvas: Canvas,
        create: Create,
        clipboard: Clipboard,
        elementFactory: ElementFactory,
        eventBus: EventBus,
        modeling: Modeling,
        mouse: Mouse,
        rules: Rules,
    ) {
        super(
            canvas,
            create,
            clipboard,
            elementFactory,
            eventBus,
            modeling,
            mouse,
            rules,
        );

        // `children` is the list diagram-js descends into next; listeners
        // narrow it in place.
        eventBus.on("copyPaste.createTree", (event: any) => {
            const cutElements = this.cutElements;
            if (!cutElements) return;
            const children: Element[] = event.children;
            const cutChildren = children.filter((child) =>
                cutElements.has(child),
            );
            children.splice(0, children.length, ...cutChildren);
        });
    }

    override cut(elements: Element[]): Tree {
        this.cutElements = new Set(elements);
        try {
            return super.cut(elements);
        } finally {
            this.cutElements = undefined;
        }
    }
}
