// Ported from diagram-js's `lib/features/bendpoints/Bendpoints.js`.
// Copyright (c) 2014-present Camunda Services GmbH, under the MIT License,
// whose full text is in `public/THIRD_PARTY_NOTICES.txt`, which the package
// ships.
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";
import {
    BENDPOINT_CLS,
    SEGMENT_DRAGGER_CLS,
    addBendpoint,
    addSegmentDragger,
    calculateSegmentMoveRegion,
    getConnectionIntersection,
} from "diagram-js/lib/features/bendpoints/BendpointUtil";
import type ConnectionSegmentMove from "diagram-js/lib/features/bendpoints/ConnectionSegmentMove";
import type InteractionEvents from "diagram-js/lib/features/interaction-events/InteractionEvents";
import type { Element as DiagramElement } from "diagram-js/lib/model/Types";
import { getMidPoint, pointsAligned } from "diagram-js/lib/util/Geometry";
import type { Intersection } from "diagram-js/lib/util/LineIntersection";
import { isPrimaryButton } from "diagram-js/lib/util/Mouse";
import { translate } from "diagram-js/lib/util/SvgTransformUtil";
import type { Point } from "diagram-js/lib/util/Types";
import {
    append as svgAppend,
    attr as svgAttr,
    classes as svgClasses,
    create as svgCreate,
    remove as svgRemove,
} from "tiny-svg";

import {
    type CancelableEvent,
    listen,
} from "../../../shared/infrastructure/eventBusListeners";

import type { EditorReadOnly } from "../read-only/EditorReadOnly";

/** What this service reads of an element: a connection has waypoints. */
interface CanvasItem {
    readonly id: string;
    readonly waypoints?: Point[];
}

interface ElementEvent {
    readonly element: CanvasItem;
}

interface MarkerEvent extends ElementEvent {
    readonly marker: string;
    readonly add: boolean;
}

interface PointerEvent extends ElementEvent, CancelableEvent {
    readonly originalEvent: MouseEvent;
}

interface IdChange extends ElementEvent {
    readonly newId: string;
}

const CONTAINER_CLASS = "djs-bendpoints";

/**
 * The bendpoint handles of the connections, as diagram-js's `Bendpoints`
 * draws them and with its interface, which hosts reach as the `bendpoints`
 * service (ADR ARC-13). The handles of a connection live
 * in one container in the overlays layer, found by element id in a map, not
 * by a query over the layer: such a query walks the containers of every
 * connection, so marking each connection of a selection took time
 * quadratic in the connections.
 *
 * A container is drawn only when the user can reach its handles: on hover,
 * on a pointer move over the connection, or when the connection becomes the
 * selection's first element. Until then the connection's markers are kept,
 * and its container starts with them, so a selection of many connections
 * draws no handles at all; diagram-js hides them in a multi-selection. A
 * read-only story has nothing to pull, so none is drawn there (ADR EDT-11).
 */
export class BendpointHandles {
    static $inject: string[] = [
        "eventBus",
        "canvas",
        "interactionEvents",
        "bendpointMove",
        "connectionSegmentMove",
        "editorReadOnly",
    ];

    private readonly containers = new Map<string, SVGElement>();

    /** The markers of each connection without a container, by element id. */
    private readonly pendingMarkers = new Map<string, Set<string>>();

    constructor(
        eventBus: EventBus,
        private readonly canvas: Canvas,
        private readonly interactionEvents: InteractionEvents,
        private readonly bendpointMove: BendpointMove,
        private readonly connectionSegmentMove: ConnectionSegmentMove,
        private readonly readOnly: EditorReadOnly,
    ) {
        listen<ElementEvent>(eventBus, "connection.changed", ({ element }) =>
            this.updateHandles(element),
        );
        listen<ElementEvent>(eventBus, "connection.remove", ({ element }) =>
            this.forget(element),
        );
        listen<MarkerEvent>(eventBus, "element.marker.update", (event) =>
            this.mark(event),
        );
        listen<PointerEvent>(eventBus, "element.mousemove", (event) =>
            this.follow(event),
        );
        listen<PointerEvent>(eventBus, "element.mousedown", (event) =>
            this.press(event),
        );
        listen<{ newSelection: CanvasItem[] }>(
            eventBus,
            "selection.changed",
            ({ newSelection }) => {
                const primary = newSelection[0];
                if (primary?.waypoints && !this.readOnly.current) {
                    this.addHandles(primary);
                }
            },
        );
        listen<ElementEvent>(eventBus, "element.hover", ({ element }) => {
            if (element.waypoints && !this.readOnly.current) {
                this.addHandles(element);
            }
        });
        listen<ElementEvent>(eventBus, "element.out", ({ element }) =>
            this.leave(element),
        );
        listen<IdChange>(eventBus, "element.updateId", (change) =>
            this.rename(change),
        );
    }

    /** The connection's container, drawn with its handles if it has none. */
    addHandles(connection: CanvasItem): SVGElement {
        let container = this.getBendpointsContainer(connection);
        if (!container) {
            container = this.getBendpointsContainer(connection, true);
            this.createBendpoints(container, connection);
            this.createSegmentDraggers(container, connection);
        }
        return container;
    }

    /** Redraws the handles of a connection that has a container. */
    updateHandles(connection: CanvasItem): void {
        const container = this.getBendpointsContainer(connection);
        if (!container) return;
        for (const handle of [SEGMENT_DRAGGER_CLS, BENDPOINT_CLS]) {
            container
                .querySelectorAll(`.${handle}`)
                .forEach((node) => svgRemove(node as SVGElement));
        }
        this.createSegmentDraggers(container, connection);
        this.createBendpoints(container, connection);
    }

    getBendpointsContainer(element: CanvasItem): SVGElement | null;
    getBendpointsContainer(element: CanvasItem, create: true): SVGElement;
    getBendpointsContainer(
        element: CanvasItem,
        create = false,
    ): SVGElement | null {
        const existing = this.containers.get(element.id) ?? null;
        if (existing || !create) return existing;

        const container = svgCreate("g");
        svgAttr(container, { "data-element-id": element.id });
        svgClasses(container).add(CONTAINER_CLASS);
        for (const marker of this.pendingMarkers.get(element.id) ?? []) {
            svgClasses(container).add(marker);
        }
        this.pendingMarkers.delete(element.id);
        svgAppend(this.canvas.getLayer("overlays"), container);
        this.containers.set(element.id, container);

        this.forwardPointer(container, "mousedown", element);
        this.forwardPointer(container, "click", element);
        this.forwardPointer(container, "dblclick", element);
        return container;
    }

    /** Removes every container; each keeps its markers for the next one. */
    removeAllHandles(): void {
        for (const [id, container] of this.containers) {
            const markers = [...container.classList].filter(
                (name) => name !== CONTAINER_CLASS,
            );
            if (markers.length) this.pendingMarkers.set(id, new Set(markers));
            svgRemove(container);
        }
        this.containers.clear();
    }

    getSegmentDragger(index: number, container: SVGElement): SVGElement | null {
        return container.querySelector<SVGElement>(
            `.djs-segment-dragger[data-segment-idx="${index}"]`,
        );
    }

    private mark({ element, marker, add }: MarkerEvent): void {
        if (!element.waypoints) return;
        const container = this.getBendpointsContainer(element);
        if (container) {
            if (add) svgClasses(container).add(marker);
            else svgClasses(container).remove(marker);
            return;
        }
        const markers = this.pendingMarkers.get(element.id) ?? new Set();
        if (add) markers.add(marker);
        else markers.delete(marker);
        if (markers.size) this.pendingMarkers.set(element.id, markers);
        else this.pendingMarkers.delete(element.id);
    }

    private forget({ id }: CanvasItem): void {
        const container = this.containers.get(id);
        if (container) svgRemove(container);
        this.containers.delete(id);
        this.pendingMarkers.delete(id);
    }

    /**
     * diagram-js fires the change before the element takes its new id, so
     * the entries move from the id the element still carries.
     */
    private rename({ element, newId }: IdChange): void {
        if (!element.waypoints) return;
        const container = this.containers.get(element.id);
        if (container) {
            svgAttr(container, { "data-element-id": newId });
            this.containers.delete(element.id);
            this.containers.set(newId, container);
        }
        const markers = this.pendingMarkers.get(element.id);
        if (markers) {
            this.pendingMarkers.delete(element.id);
            this.pendingMarkers.set(newId, markers);
        }
    }

    private follow({ element, originalEvent }: PointerEvent): void {
        const { waypoints } = element;
        if (!waypoints || this.readOnly.current) return;
        // An activity that only took markers has no handles yet, and an
        // empty container would keep it from ever getting them.
        const container = this.addHandles(element);
        const intersection = getConnectionIntersection(
            this.canvas,
            waypoints,
            originalEvent,
        );
        if (!intersection) return;

        const floating = container.querySelector<SVGElement>(".floating");
        if (floating) {
            translate(floating, intersection.point.x, intersection.point.y);
            // Shown only once placed, so it never appears at (0, 0).
            svgClasses(floating).add("positioned");
        }
        if (!intersection.bendpoint) {
            this.moveSegmentDragger(container, intersection, waypoints);
        }
    }

    /** Hides the floating bendpoint until the next move places it. */
    private leave(element: CanvasItem): void {
        if (!element.waypoints) return;
        const container = this.getBendpointsContainer(element);
        const floating = container?.querySelector<SVGElement>(".floating");
        if (floating) {
            svgClasses(floating).remove("positioned");
        }
    }

    /**
     * Starts a segment move in the middle third of an aligned segment and a
     * bendpoint move anywhere else, and stops the press there, so no other
     * drag starts from it.
     */
    private press(event: PointerEvent): void {
        if (this.readOnly.current) return;
        const { element: connection, originalEvent } = event;
        if (!isPrimaryButton(originalEvent) || !connection.waypoints) return;
        const { waypoints } = connection;
        const intersection = getConnectionIntersection(
            this.canvas,
            waypoints,
            originalEvent,
        );
        if (!intersection) return;

        const result = isSegmentMiddle(intersection, waypoints)
            ? this.connectionSegmentMove.start(
                  originalEvent,
                  connection,
                  intersection.index,
              )
            : this.bendpointMove.start(
                  originalEvent,
                  connection,
                  intersection.index,
                  !intersection.bendpoint,
              );
        if (result !== false) {
            event.stopPropagation();
        }
    }

    private forwardPointer(
        node: SVGElement,
        eventName: string,
        element: CanvasItem,
    ): void {
        node.addEventListener(eventName, (event) => {
            this.interactionEvents.triggerMouseEvent(
                eventName,
                event as MouseEvent,
                element as DiagramElement,
            );
            event.stopPropagation();
        });
    }

    private createBendpoints(
        container: SVGElement,
        connection: CanvasItem,
    ): void {
        for (const { x, y } of connection.waypoints ?? []) {
            const bendpoint = addBendpoint(container, undefined);
            svgAppend(container, bendpoint);
            translate(bendpoint, x, y);
        }
        addBendpoint(container, "floating");
    }

    private createSegmentDraggers(
        container: SVGElement,
        connection: CanvasItem,
    ): void {
        const waypoints = connection.waypoints ?? [];
        for (let index = 1; index < waypoints.length; index++) {
            const start = waypoints[index - 1];
            const end = waypoints[index];
            if (pointsAligned(start, end)) {
                const dragger = addSegmentDragger(container, start, end);
                svgAttr(dragger, { "data-segment-idx": index });
                this.forwardPointer(dragger, "mousemove", connection);
            }
        }
    }

    private moveSegmentDragger(
        container: SVGElement,
        intersection: Intersection,
        waypoints: Point[],
    ): void {
        const dragger = this.getSegmentDragger(intersection.index, container);
        const visual = dragger?.querySelector<SVGElement>(".djs-visual");
        if (!visual) return;
        const start = waypoints[intersection.index - 1];
        const end = waypoints[intersection.index];
        const mid = getMidPoint(start, end);
        const x = intersection.point.x - mid.x;
        const y = intersection.point.y - mid.y;
        // A vertical segment's dragger is drawn rotated.
        if (pointsAligned(start, end) === "v") {
            translate(visual, y, x);
        } else {
            translate(visual, x, y);
        }
    }
}

/**
 * Whether the pointer is on an aligned segment, within the middle region of
 * its length that moves the whole segment.
 */
function isSegmentMiddle(
    intersection: Intersection,
    waypoints: Point[],
): boolean {
    const { index, point } = intersection;
    if (index <= 0 || intersection.bendpoint) return false;
    const start = waypoints[index - 1];
    const end = waypoints[index];
    const alignment = pointsAligned(start, end);
    if (!alignment) return false;
    const length = alignment === "h" ? end.x - start.x : end.y - start.y;
    const threshold = calculateSegmentMoveRegion(length) / 2;
    const mid = getMidPoint(start, end);
    return (
        Math.abs(point.x - mid.x) <= threshold &&
        Math.abs(point.y - mid.y) <= threshold
    );
}
