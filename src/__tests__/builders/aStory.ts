import type {
    ConnectionRecord,
    ElementRecord,
} from "../../story/domain/elementRecord";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { WRITTEN_EGN_VERSION } from "../../story/domain/storyDocument";
import { ElementType } from "../../story/domain/elementTypes";
import type { Scope } from "../../story/domain/scope";

/**
 * Builds element records and story documents without a canvas, so specs in
 * every tier start from the same readable story. It imports only domain files
 * (ADR ARC-1), which keeps it usable in the node `domain` project.
 *
 * Ids are the ones given, or numbered per element type in the order added
 * (`activity_1`, `group_1`, `annotation_link_1`). Elements that are not
 * connections and have no position take the next slot of a row that starts
 * at (100, 100) and steps 200 to the right per element, so a story built the same way always has the same
 * geometry.
 */

export interface Point {
    readonly x: number;
    readonly y: number;
}

export interface Size {
    readonly width: number;
    readonly height: number;
}

export interface IconElementOptions {
    readonly label?: string;
    /** The icon name, without the element-type prefix. */
    readonly icon?: string;
    /** Top-left corner. */
    readonly at?: Point;
    readonly size?: Size;
    readonly color?: string;
}

export interface ActivityOptions {
    readonly id?: string;
    readonly label?: string;
    /** Omitted: the activity carries no sequence number at all. */
    readonly number?: number | null;
    readonly multipleNumberAllowed?: boolean;
    readonly color?: string;
}

export interface GroupOptions {
    readonly id?: string;
    readonly label?: string;
    readonly color?: string;
    /** Top-left corner; without it the group encloses its members. */
    readonly at?: Point;
    readonly size?: Size;
}

export interface AnnotationOptions {
    readonly text?: string;
    /** The element an annotation link connects to the annotation. */
    readonly annotates?: string;
    readonly at?: Point;
    readonly size?: Size;
}

/** The icon set of a story document; omitted categories become empty. */
export interface DocumentIconSet {
    readonly name?: string;
    readonly actors?: { readonly [name: string]: string };
    readonly workObjects?: { readonly [name: string]: string };
}

const DEFAULT_ACTOR_ICON = "Person";
const DEFAULT_WORK_OBJECT_ICON = "Document";
const ICON_SIZE: Size = { width: 75, height: 75 };
const ANNOTATION_SIZE: Size = { width: 100, height: 30 };
const EMPTY_GROUP_SIZE: Size = { width: 300, height: 200 };
const GROUP_PADDING = 40;
const FIRST_SLOT: Point = { x: 100, y: 100 };
const SLOT_STEP = 200;

type BuiltRecord = ElementRecord & Record<string, unknown>;

interface Bounds {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export function aStory(): StoryBuilder {
    return new StoryBuilder();
}

export class StoryBuilder {
    private readonly records: BuiltRecord[] = [];
    private title = "";
    private description = "";
    private scope?: Scope;
    private activityCount = 0;
    private groupCount = 0;
    private annotationLinkCount = 0;

    titled(title: string): this {
        this.title = title;
        return this;
    }

    described(description: string): this {
        this.description = description;
        return this;
    }

    scoped(scope: Scope): this {
        this.scope = scope;
        return this;
    }

    actor(id: string, options: IconElementOptions = {}): this {
        return this.addIconElement(
            id,
            ElementType.ACTOR + (options.icon ?? DEFAULT_ACTOR_ICON),
            options,
        );
    }

    workObject(id: string, options: IconElementOptions = {}): this {
        return this.addIconElement(
            id,
            ElementType.WORK_OBJECT +
                (options.icon ?? DEFAULT_WORK_OBJECT_ICON),
            options,
        );
    }

    activity(
        sourceId: string,
        targetId: string,
        options: ActivityOptions = {},
    ): this {
        this.activityCount++;
        this.records.push({
            id: options.id ?? `activity_${this.activityCount}`,
            type: ElementType.ACTIVITY,
            name: options.label ?? "",
            source: sourceId,
            target: targetId,
            ...(options.number !== undefined ? { number: options.number } : {}),
            ...(options.multipleNumberAllowed !== undefined
                ? { multipleNumberAllowed: options.multipleNumberAllowed }
                : {}),
            ...(options.color !== undefined
                ? { pickedColor: options.color }
                : {}),
            waypoints: this.waypointsBetween(sourceId, targetId),
        } as unknown as BuiltRecord);
        return this;
    }

    /** Draws the group around its members, which must already be added. */
    group(memberIds: readonly string[], options: GroupOptions = {}): this {
        this.groupCount++;
        const id = options.id ?? `group_${this.groupCount}`;
        const members = memberIds.map((memberId) => this.record(memberId));
        const fitted =
            members.length > 0
                ? padded(enclosing(members.map(boundsOf)), GROUP_PADDING)
                : { ...this.nextSlot(), ...EMPTY_GROUP_SIZE };
        const bounds = { ...fitted, ...options.at, ...options.size };

        members.forEach((member) => {
            member["parent"] = id;
        });
        this.records.push({
            id,
            type: ElementType.GROUP,
            name: options.label ?? "",
            ...bounds,
            ...(options.color !== undefined
                ? { pickedColor: options.color }
                : {}),
        } as unknown as BuiltRecord);
        return this;
    }

    annotation(id: string, options: AnnotationOptions = {}): this {
        this.records.push({
            id,
            type: ElementType.ANNOTATION,
            name: "",
            text: options.text ?? "",
            ...(options.at ?? this.nextSlot()),
            ...(options.size ?? ANNOTATION_SIZE),
        } as unknown as BuiltRecord);

        if (options.annotates !== undefined) {
            this.annotationLinkCount++;
            this.records.push({
                id: `annotation_link_${this.annotationLinkCount}`,
                type: ElementType.ANNOTATION_LINK,
                name: "",
                source: options.annotates,
                target: id,
                waypoints: this.waypointsBetween(options.annotates, id),
            } as unknown as BuiltRecord);
        }
        return this;
    }

    /** Fresh copies, so a spec may mutate them without changing the builder. */
    build(): ElementRecord[] {
        return structuredClone(this.records);
    }

    toDocument(iconSet: DocumentIconSet): DomainStoryDocument {
        return {
            iconSet: {
                name: iconSet.name ?? "",
                actors: { ...iconSet.actors },
                workObjects: { ...iconSet.workObjects },
            },
            domainStory: {
                title: this.title,
                description: this.description,
                version: WRITTEN_EGN_VERSION,
                ...(this.scope !== undefined
                    ? { scope: { ...this.scope } }
                    : {}),
                businessObjects: this.build(),
            },
        };
    }

    private addIconElement(
        id: string,
        type: string,
        options: IconElementOptions,
    ) {
        this.records.push({
            id,
            type,
            name: options.label ?? "",
            ...(options.at ?? this.nextSlot()),
            ...(options.size ?? ICON_SIZE),
            ...(options.color !== undefined
                ? { pickedColor: options.color }
                : {}),
        } as unknown as BuiltRecord);
        return this;
    }

    private nextSlot(): Point {
        const placedCount = this.records.filter(
            (record) => !("source" in record),
        ).length;
        return { x: FIRST_SLOT.x + placedCount * SLOT_STEP, y: FIRST_SLOT.y };
    }

    private record(id: string): BuiltRecord {
        const record = this.records.find((candidate) => candidate.id === id);
        if (!record) throw missingElementError(id);
        return record;
    }

    /**
     * Docks on the borders that face each other: left and right when the
     * elements are further apart horizontally, top and bottom otherwise.
     */
    private waypointsBetween(sourceId: string, targetId: string) {
        const source = boundsOf(this.record(sourceId));
        const target = boundsOf(this.record(targetId));
        const deltaX = centerOf(target).x - centerOf(source).x;
        const deltaY = centerOf(target).y - centerOf(source).y;

        const [start, end] =
            Math.abs(deltaX) >= Math.abs(deltaY)
                ? [
                      {
                          x: deltaX >= 0 ? right(source) : source.x,
                          y: centerOf(source).y,
                      },
                      {
                          x: deltaX >= 0 ? target.x : right(target),
                          y: centerOf(target).y,
                      },
                  ]
                : [
                      {
                          x: centerOf(source).x,
                          y: deltaY >= 0 ? bottom(source) : source.y,
                      },
                      {
                          x: centerOf(target).x,
                          y: deltaY >= 0 ? target.y : bottom(target),
                      },
                  ];
        return [start, end].map((point) => ({
            ...point,
            original: { ...point },
        }));
    }
}

/** Only for an element that is no connection. */
function boundsOf(record: BuiltRecord): Bounds {
    const { x, y, width, height } = record as Exclude<
        ElementRecord,
        ConnectionRecord
    >;
    return { x, y, width: width ?? 0, height: height ?? 0 };
}

function centerOf(bounds: Bounds): Point {
    return {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
    };
}

function right(bounds: Bounds): number {
    return bounds.x + bounds.width;
}

function bottom(bounds: Bounds): number {
    return bounds.y + bounds.height;
}

function enclosing(boundsList: readonly Bounds[]): Bounds {
    const left = Math.min(...boundsList.map((bounds) => bounds.x));
    const top = Math.min(...boundsList.map((bounds) => bounds.y));
    return {
        x: left,
        y: top,
        width: Math.max(...boundsList.map(right)) - left,
        height: Math.max(...boundsList.map(bottom)) - top,
    };
}

function padded(bounds: Bounds, padding: number): Bounds {
    return {
        x: bounds.x - padding,
        y: bounds.y - padding,
        width: bounds.width + 2 * padding,
        height: bounds.height + 2 * padding,
    };
}

function missingElementError(id: string): Error {
    return new Error(`No element ${JSON.stringify(id)} in the story`);
}
