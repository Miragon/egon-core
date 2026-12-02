import type {
    LabelDictionary,
    LabelEntry,
    LabelRenameBatch,
} from "../../labelDictionary/domain/LabelDictionary";
import type {
    PngExportRequest,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../../modeler/domain/export/VisualExport";
import type { ViewportData } from "../../modeler/domain/model/Viewport";
import type {
    ColorPickerClosedData,
    ColorPickerRequestData,
    ImportRepairData,
    ModelerPort,
} from "../../modeler/domain/ports/ModelerPort";
import type { BusinessObject } from "../../story/domain/businessObject";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../story/domain/elementTypes";
import {
    createReplayStory,
    type ReplayStartOptions,
    type ReplayState,
    type ReplayStory,
} from "../../story/domain/replay";
import { linkElements } from "../builders/elementGraph";
import { InjectedFailures, Subscriptions } from "./Subscriptions";

type FakeModelerEvents = {
    "story.changed": () => void;
    "viewport.changed": (viewport: ViewportData) => void;
    "import.repaired": (repair: ImportRepairData) => void;
    "labels.changed": (labels: LabelDictionary) => void;
    "replay.changed": (state: ReplayState) => void;
    "colorPicker.requested": (request: ColorPickerRequestData) => void;
    "colorPicker.closed": (closed: ColorPickerClosedData) => void;
};

export type FakeModelerEventName = keyof FakeModelerEvents;

type MutableRecord = BusinessObject & {
    waypoints?: { x: number; y: number; original?: { x: number; y: number } }[];
};

/** The view a client starts with, before any story is shown. */
export const INITIAL_FAKE_VIEWPORT: ViewportData = {
    x: 0,
    y: 0,
    width: 1000,
    height: 800,
};

const DEFAULT_EXPORT_PADDING = 20;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const PNG_REQUEST_KEYS: ReadonlySet<string> = new Set<keyof PngExportRequest>([
    "padding",
    "background",
    "includeTitle",
    "includeDescription",
    "scale",
    "cancellation",
]);

function emptyStory(): DomainStoryDocument {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [],
            title: "",
            description: "",
            version: "4.0.0",
        },
    };
}

function isConnection(record: BusinessObject): boolean {
    return (
        record.type === ElementTypes.ACTIVITY ||
        record.type === ElementTypes.CONNECTION
    );
}

/**
 * An in-memory `ModelerPort` for service specs (ADR TST-5). It holds one
 * story document instead of a canvas:
 * - import replaces the story whole, or not at all when it fails, and
 *   reports a repair a spec announced with `repairNextImport`;
 * - align, fit, label renames and picked colors change that story, and the
 *   visual exports measure it;
 * - replay steps through the story with the domain's replay rules;
 * - subscriptions follow ADR API-2. Events are delivered synchronously, not
 *   debounced, and never after `destroy()`;
 * - a PNG export request with a key the port does not define is rejected,
 *   so a host-side option such as an `AbortSignal` cannot leak through.
 */
export class FakeModelerPort implements ModelerPort {
    private readonly subscriptions = new Subscriptions<FakeModelerEvents>([
        "story.changed",
        "viewport.changed",
        "import.repaired",
        "labels.changed",
        "replay.changed",
        "colorPicker.requested",
        "colorPicker.closed",
    ]);
    private readonly failures = new InjectedFailures<keyof ModelerPort>();
    private story = emptyStory();
    private viewport: ViewportData = { ...INITIAL_FAKE_VIEWPORT };
    private nextRepair?: ImportRepairData;
    private replay: ReplayStory = { steps: [], groupElementIds: [] };
    private replayActive = false;
    private replayStepIndex: number | null = null;
    private replayShowsGroups = false;
    private readonly openColorRequests = new Map<string, readonly string[]>();
    private colorRequestCount = 0;
    private destroyCount = 0;

    // --- Spec controls ---

    /** The next call of `method` throws `error`, once. */
    failNext(method: keyof ModelerPort, error: unknown): void {
        this.failures.failNext(method, error);
    }

    /** The next successful import reports this repair before it returns. */
    repairNextImport(repair: ImportRepairData): void {
        this.nextRepair = repair;
    }

    /** What a canvas event would deliver; unknown names throw. */
    emit<Name extends FakeModelerEventName>(
        event: Name,
        ...payload: Parameters<FakeModelerEvents[Name]>
    ): void {
        if (this.destroyed) return;
        this.subscriptions.emit(event, ...payload);
    }

    subscriberCount(event: FakeModelerEventName): number {
        return this.subscriptions.count(event);
    }

    /** A user opens the color picker on these elements; returns the request id. */
    requestColor(
        elementIds: readonly string[],
        color = "#000000",
        anchor = { x: 0, y: 0 },
    ): string {
        this.colorRequestCount++;
        const requestId = `color_request_${this.colorRequestCount}`;
        this.openColorRequests.set(requestId, [...elementIds]);
        this.emit("colorPicker.requested", {
            requestId,
            elementIds: [...elementIds],
            color,
            anchor,
        });
        return requestId;
    }

    get destroyed(): boolean {
        return this.destroyCount > 0;
    }

    get destroyCalls(): number {
        return this.destroyCount;
    }

    // --- Story documents ---

    import(document: DomainStoryDocument): void {
        this.failures.throwIfArmed("import");
        this.story = structuredClone(document);
        this.replay = { steps: [], groupElementIds: [] };
        this.replayActive = false;
        this.replayStepIndex = null;
        const repair = this.nextRepair;
        this.nextRepair = undefined;
        if (repair) {
            this.emit("import.repaired", {
                removedConnectionIds: [...repair.removedConnectionIds],
            });
        }
    }

    export(): DomainStoryDocument {
        this.failures.throwIfArmed("export");
        return structuredClone(this.story);
    }

    async exportSVG(options: SvgExportOptions = {}): Promise<SvgExportResult> {
        this.failures.throwIfArmed("exportSVG");
        const { width, height } = this.exportSize(options.padding);
        const title = this.story.domainStory.title;
        return {
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>${title}</title></svg>`,
            width,
            height,
        };
    }

    /** Settles on the next microtask unless the request is cancelled first. */
    exportPNG(request: PngExportRequest = {}): Promise<PngExportResult> {
        this.failures.throwIfArmed("exportPNG");
        const unknownKey = Object.keys(request).find(
            (key) => !PNG_REQUEST_KEYS.has(key),
        );
        if (unknownKey) {
            return Promise.reject(
                new TypeError(`Unknown PNG export request key: ${unknownKey}`),
            );
        }
        const scale = request.scale ?? 1;
        const { width, height } = this.exportSize(request.padding);
        const cancellation = request.cancellation;
        return new Promise((resolve, reject) => {
            const abort = () =>
                reject(new DOMException("Export cancelled", "AbortError"));
            if (cancellation?.aborted) {
                abort();
                return;
            }
            const stopListening = cancellation?.onCancel(abort);
            queueMicrotask(() => {
                stopListening?.();
                resolve({
                    bytes: new Uint8Array(PNG_SIGNATURE),
                    width: width * scale,
                    height: height * scale,
                });
            });
        });
    }

    // --- Labels ---

    getLabelDictionary(): LabelDictionary {
        this.failures.throwIfArmed("getLabelDictionary");
        return this.labelDictionary();
    }

    renameLabels(changes: LabelRenameBatch): readonly string[] {
        this.failures.throwIfArmed("renameLabels");
        const renamed: string[] = [];
        for (const record of this.records()) {
            const category =
                record.type === ElementTypes.ACTIVITY
                    ? "activity"
                    : record.type.startsWith(ElementTypes.WORKOBJECT)
                      ? "workObject"
                      : undefined;
            const change = changes.find(
                (candidate) =>
                    candidate.category === category &&
                    candidate.originalName === record.name,
            );
            if (change && change.name !== record.name) {
                record.name = change.name;
                renamed.push(record.id);
            }
        }
        if (renamed.length > 0) {
            this.emit("story.changed");
            this.emit("labels.changed", this.labelDictionary());
        }
        return renamed;
    }

    // --- Replay ---

    getReplayState(): ReplayState {
        this.failures.throwIfArmed("getReplayState");
        return this.replayState();
    }

    startReplay(options: ReplayStartOptions = {}): ReplayState {
        this.failures.throwIfArmed("startReplay");
        return this.changeReplay(() => {
            if (options.showGroups !== undefined) {
                this.replayShowsGroups = options.showGroups;
            }
            const graph = linkElements(this.records());
            this.replay = createReplayStory(graph.elements, graph.groups);
            this.replayActive = this.replay.steps.length > 0;
            this.replayStepIndex = this.replayActive ? 0 : null;
        });
    }

    stopReplay(): ReplayState {
        this.failures.throwIfArmed("stopReplay");
        return this.changeReplay(() => {
            this.replayActive = false;
            this.replayStepIndex = null;
            this.replay = { steps: [], groupElementIds: [] };
        });
    }

    nextReplayStep(): ReplayState {
        this.failures.throwIfArmed("nextReplayStep");
        return this.seek((this.replayStepIndex ?? 0) + 1);
    }

    previousReplayStep(): ReplayState {
        this.failures.throwIfArmed("previousReplayStep");
        return this.seek((this.replayStepIndex ?? 0) - 1);
    }

    seekReplayStep(index: number): ReplayState {
        this.failures.throwIfArmed("seekReplayStep");
        return this.seek(index);
    }

    setReplayShowGroups(value: boolean): ReplayState {
        this.failures.throwIfArmed("setReplayShowGroups");
        return this.changeReplay(() => {
            this.replayShowsGroups = value;
        });
    }

    // --- Viewport ---

    getViewport(): ViewportData {
        this.failures.throwIfArmed("getViewport");
        return { ...this.viewport };
    }

    setViewport(viewport: ViewportData): void {
        this.failures.throwIfArmed("setViewport");
        this.showViewport(viewport);
    }

    /** Moves the story so top-left corner of its elements lies at (0, 0). */
    alignToOrigin(): void {
        this.failures.throwIfArmed("alignToOrigin");
        this.align();
    }

    /** Aligns, then shows exactly the story's bounds. */
    fitToScreen(): void {
        this.failures.throwIfArmed("fitToScreen");
        this.align();
        const bounds = this.storyBounds();
        if (bounds) this.showViewport(bounds);
    }

    // --- Events ---

    onStoryChanged(callback: () => void): void {
        this.subscribe("onStoryChanged", "story.changed", callback);
    }

    onViewportChanged(callback: (viewport: ViewportData) => void): void {
        this.subscribe("onViewportChanged", "viewport.changed", callback);
    }

    onImportRepaired(callback: (repair: ImportRepairData) => void): void {
        this.subscribe("onImportRepaired", "import.repaired", callback);
    }

    offStoryChanged(callback: () => void): void {
        this.unsubscribe("offStoryChanged", "story.changed", callback);
    }

    offViewportChanged(callback: (viewport: ViewportData) => void): void {
        this.unsubscribe("offViewportChanged", "viewport.changed", callback);
    }

    offImportRepaired(callback: (repair: ImportRepairData) => void): void {
        this.unsubscribe("offImportRepaired", "import.repaired", callback);
    }

    onLabelsChanged(callback: (labels: LabelDictionary) => void): void {
        this.subscribe("onLabelsChanged", "labels.changed", callback);
    }

    offLabelsChanged(callback: (labels: LabelDictionary) => void): void {
        this.unsubscribe("offLabelsChanged", "labels.changed", callback);
    }

    onReplayChanged(callback: (state: ReplayState) => void): void {
        this.subscribe("onReplayChanged", "replay.changed", callback);
    }

    offReplayChanged(callback: (state: ReplayState) => void): void {
        this.unsubscribe("offReplayChanged", "replay.changed", callback);
    }

    onColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.subscribe(
            "onColorPickerRequested",
            "colorPicker.requested",
            callback,
        );
    }

    onColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.subscribe("onColorPickerClosed", "colorPicker.closed", callback);
    }

    offColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.unsubscribe(
            "offColorPickerRequested",
            "colorPicker.requested",
            callback,
        );
    }

    offColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.unsubscribe(
            "offColorPickerClosed",
            "colorPicker.closed",
            callback,
        );
    }

    // --- Color picker ---

    /** Paints the request's elements; false for a request that is not open. */
    confirmPickedColor(requestId: string, color: string): boolean {
        this.failures.throwIfArmed("confirmPickedColor");
        const elementIds = this.openColorRequests.get(requestId);
        if (!elementIds) return false;
        this.records()
            .filter((record) => elementIds.includes(record.id))
            .forEach((record) => {
                record.pickedColor = color;
            });
        this.closeColorRequest(requestId);
        this.emit("story.changed");
        return true;
    }

    cancelColorPicker(requestId: string): boolean {
        this.failures.throwIfArmed("cancelColorPicker");
        if (!this.openColorRequests.has(requestId)) return false;
        this.closeColorRequest(requestId);
        return true;
    }

    /**
     * Counted before an armed failure throws: the attempt is what matters.
     * Subscriptions stay so a spec can see what a caller failed to release;
     * `emit` delivers nothing once destroyed.
     */
    destroy(): void {
        this.destroyCount++;
        this.failures.throwIfArmed("destroy");
    }

    // --- Internals ---

    private subscribe<Name extends FakeModelerEventName>(
        method: keyof ModelerPort,
        event: Name,
        callback: FakeModelerEvents[Name],
    ): void {
        this.failures.throwIfArmed(method);
        this.subscriptions.add(event, callback);
    }

    private unsubscribe<Name extends FakeModelerEventName>(
        method: keyof ModelerPort,
        event: Name,
        callback: FakeModelerEvents[Name],
    ): void {
        this.failures.throwIfArmed(method);
        this.subscriptions.remove(event, callback);
    }

    private records(): MutableRecord[] {
        return this.story.domainStory.businessObjects as MutableRecord[];
    }

    private elementsOtherThanConnections(): MutableRecord[] {
        return this.records().filter((record) => !isConnection(record));
    }

    private storyBounds(): ViewportData | undefined {
        const elements = this.elementsOtherThanConnections();
        if (elements.length === 0) return undefined;
        const left = Math.min(...elements.map((element) => element.x));
        const top = Math.min(...elements.map((element) => element.y));
        const right = Math.max(
            ...elements.map((element) => element.x + (element.width ?? 0)),
        );
        const bottom = Math.max(
            ...elements.map((element) => element.y + (element.height ?? 0)),
        );
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    private exportSize(padding = DEFAULT_EXPORT_PADDING) {
        const bounds = this.storyBounds() ?? { width: 0, height: 0 };
        return {
            width: bounds.width + 2 * padding,
            height: bounds.height + 2 * padding,
        };
    }

    private align(): void {
        const bounds = this.storyBounds();
        if (!bounds || (bounds.x === 0 && bounds.y === 0)) return;
        for (const record of this.records()) {
            if (isConnection(record)) {
                record.waypoints?.forEach((waypoint) => {
                    waypoint.x -= bounds.x;
                    waypoint.y -= bounds.y;
                    if (waypoint.original) {
                        waypoint.original.x -= bounds.x;
                        waypoint.original.y -= bounds.y;
                    }
                });
            } else {
                record.x -= bounds.x;
                record.y -= bounds.y;
            }
        }
        this.emit("story.changed");
    }

    private showViewport(viewport: ViewportData): void {
        this.viewport = {
            x: viewport.x,
            y: viewport.y,
            width: viewport.width,
            height: viewport.height,
        };
        this.emit("viewport.changed", { ...this.viewport });
    }

    private labelDictionary(): LabelDictionary {
        const distinct = (type: (record: MutableRecord) => boolean) =>
            [
                ...new Set(
                    this.records()
                        .filter((record) => type(record) && record.name)
                        .map((record) => record.name),
                ),
            ]
                .sort((left, right) => left.localeCompare(right))
                .map((name): LabelEntry => ({ name, originalName: name }));
        return {
            activities: distinct(
                (record) => record.type === ElementTypes.ACTIVITY,
            ),
            workObjects: distinct((record) =>
                record.type.startsWith(ElementTypes.WORKOBJECT),
            ),
        };
    }

    private replayState(): ReplayState {
        const index = this.replayActive ? this.replayStepIndex : null;
        return {
            active: this.replayActive,
            stepIndex: index,
            stepCount: this.replay.steps.length,
            activityNumber:
                index === null
                    ? null
                    : (this.replay.steps[index]?.activityNumber ?? null),
            hasGroups: this.replay.groupElementIds.length > 0,
            showGroups: this.replayShowsGroups,
        };
    }

    private seek(index: number): ReplayState {
        if (!Number.isFinite(index)) {
            throw new RangeError("Replay step index must be finite");
        }
        return this.changeReplay(() => {
            if (!this.replayActive) return;
            this.replayStepIndex = Math.min(
                this.replay.steps.length - 1,
                Math.max(0, Math.trunc(index)),
            );
        });
    }

    /** Publishes `replay.changed` only when the state really changed. */
    private changeReplay(change: () => void): ReplayState {
        const before = JSON.stringify(this.replayState());
        change();
        const after = this.replayState();
        if (JSON.stringify(after) !== before) {
            this.emit("replay.changed", after);
        }
        return after;
    }

    private closeColorRequest(requestId: string): void {
        this.openColorRequests.delete(requestId);
        this.emit("colorPicker.closed", { requestId });
    }
}
