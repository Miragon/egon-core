import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Rules from "diagram-js/lib/features/rules/Rules";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Parent, Shape } from "diagram-js/lib/model/Types";

import { freeAreaCenter, type DiagramPoint } from "../../domain/model/FreeArea";
import { freePlaceFrom } from "../../domain/model/FreePlace";
import { viewRevealing } from "../../domain/model/RevealingView";
import { Viewport } from "../../domain/model/Viewport";
import { containerAt } from "../../../story/domain/dropTarget";
import { placedStoryOf } from "../../../story/domain/placedStory";
import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";
import type { DomainStoryModeling } from "../modeling/DomainStoryModeling";
import type { CanvasViewport } from "../viewport/CanvasViewport";
import type { FreeAreaSource } from "./hostFreeArea";

/**
 * Places a new element at once, for a user without a pointer: diagram-js's
 * create follows a pointer and places the element on its release, so without
 * one it would wait forever (ADR EDT-10). What follows a drop follows here
 * as well: the element lies in the group under it, is selected and opens its
 * interaction. It never reaches the dragging service, so it is no gesture.
 */
export class PointerlessPlacement {
    static $inject: string[] = [
        "canvas",
        "elementRegistry",
        "dragging",
        "rules",
        "modeling",
        "selection",
        "domainStoryGraph",
        "domainStoryCanvasViewport",
        "domainStoryInteractions",
        "domainStoryFreeArea",
    ];

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        private readonly dragging: Dragging,
        private readonly rules: Rules,
        private readonly modeling: DomainStoryModeling,
        private readonly selection: Selection,
        private readonly storyGraph: StoryGraphPort,
        private readonly viewport: CanvasViewport,
        private readonly interactions: DomainStoryInteractions,
        private readonly freeArea: FreeAreaSource,
    ) {}

    place(shape: Shape): void {
        // First, since it runs the host's code, which may change the canvas.
        const freeArea = this.freeArea.read();
        // What diagram-js's create does as it starts: a drag or an armed
        // tool ends, and the label the user was typing is committed.
        this.dragging.cancel(false);
        this.interactions.commit();

        const story = this.storyGraph.storyGraph();
        const position = freePlaceFrom(
            freeAreaCenter(
                this.viewport.readForHost(),
                this.canvas.getSize(),
                freeArea,
            ),
            story.elements.flatMap(({ bounds }) => bounds ?? []),
        );
        const target = this.elementRegistry.get(
            containerAt(placedStoryOf(story), position),
        ) as Parent;
        if (!this.rules.allowed("shape.create", { shape, target, position })) {
            return;
        }

        this.modeling.createElements([shape], position, target);
        this.selection.select(shape);
        this.showPlace(position);
        // Before the interaction, which takes the focus for its field and
        // hands it back to the canvas when it closes.
        this.canvas.focus();
        this.interactions.open(shape);
    }

    /**
     * Steps away from taken places may leave the view, soonest in one zoomed
     * in far; the user would then type the label of an element they cannot
     * see. A view that shows the place stays where it is.
     */
    private showPlace(place: DiagramPoint): void {
        const view = this.viewport.readForHost();
        const showing = viewRevealing(
            view,
            { ...place, width: 0, height: 0 },
            0,
        );
        if (
            !Viewport.fromPlainObject(showing).equals(
                Viewport.fromPlainObject(view),
            )
        ) {
            this.viewport.show(showing);
        }
    }
}
