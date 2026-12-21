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

import { GroupTree } from "../../../story/domain/groupTree";
import { placedStoryOf } from "../../../story/domain/placedStory";
import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/** A cut while it builds its clipboard tree. */
interface ActiveCut {
    readonly cutElements: ReadonlySet<Element>;
    /** The members the removal keeps on the canvas (ADR EDT-6). */
    readonly keptMemberIds: ReadonlySet<string>;
}

/**
 * A cut group keeps the members that were not selected (ADR EDT-6), so cut
 * leaves exactly those members off the clipboard, or a paste would draw them
 * twice. The domain decides which members stay, for removal and clipboard
 * alike. Copy and duplicate still take a group with its members, because
 * they remove nothing.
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
        "domainStoryGraph",
    ];

    private activeCut: ActiveCut | undefined;

    constructor(
        canvas: Canvas,
        create: Create,
        clipboard: Clipboard,
        elementFactory: ElementFactory,
        eventBus: EventBus,
        modeling: Modeling,
        mouse: Mouse,
        rules: Rules,
        private readonly storyGraph: StoryGraphPort,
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
        // change it in place. A kept member gives way to the cut elements
        // beneath it: diagram-js reaches those only through the walk, because
        // it drops every selected element that lies inside another one.
        listen(eventBus, "copyPaste.createTree", (event: any) => {
            const activeCut = this.activeCut;
            if (!activeCut) return;
            const children: Element[] = event.children;
            const walked = children.flatMap((child) =>
                activeCut.keptMemberIds.has(child.id)
                    ? cutElementsBeneath(child, activeCut.cutElements)
                    : [child],
            );
            children.splice(0, children.length, ...walked);
        });
    }

    override cut(elements: Element[]): Tree {
        const keptMembers = new GroupTree(
            placedStoryOf(this.storyGraph.storyGraph()),
        ).membersKeptOnRemoval(elements.map(({ id }) => id));
        this.activeCut = {
            cutElements: new Set(elements),
            keptMemberIds: new Set(
                keptMembers.map(({ elementId }) => elementId),
            ),
        };
        try {
            return super.cut(elements);
        } finally {
            this.activeCut = undefined;
        }
    }
}

function cutElementsBeneath(
    element: Element,
    cutElements: ReadonlySet<Element>,
): Element[] {
    const children: Element[] =
        (element as { children?: Element[] }).children ?? [];
    return children.flatMap((child) =>
        cutElements.has(child)
            ? [child]
            : cutElementsBeneath(child, cutElements),
    );
}
