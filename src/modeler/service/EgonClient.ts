import type { ModuleDeclaration } from "didi";

import type { EgonClientConfig } from "./EgonClientConfig";
import type { IconPort, ImportRepairData, ModelerPort } from "../domain/ports";
import type { ColorPickerProvider } from "./ColorPickerProvider";
import { pngExportRequest } from "./pngExportRequest";

import type {
    DomainStoryDocument,
    IconCategory,
    IconConfiguration,
    IconSet,
    IconSetData,
    ViewportData,
} from "../domain";
import type {
    PngExportOptions,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../domain/export/VisualExport";
import type {
    LabelDictionary,
    LabelRenameBatch,
} from "../../labelDictionary/domain/LabelDictionary";
import type {
    ReplayStartOptions,
    ReplayState,
} from "../../story/domain/replay";

export type EgonEventMap = {
    "story.changed": () => void;
    "viewport.changed": (viewport: ViewportData) => void;
    "icons.changed": (icons: IconSet) => void;
    "labels.changed": (labels: LabelDictionary) => void;
    "replay.changed": (state: ReplayState) => void;
    /**
     * The imported story was repaired by dropping dangling activity edges.
     * Fires before `import()` returns, so a host can warn that saving would
     * make the loss permanent.
     */
    "import.repaired": (repair: ImportRepairData) => void;
};

export type EgonEventName = keyof EgonEventMap;

/**
 * Test-only port injection that replaces the diagram-js adapters. With these
 * ports no color picker opens, whatever `config.colorPicker` says.
 */
export interface EgonClientPorts {
    modelerPort: ModelerPort;
    iconPort: IconPort;
}

/** The editor behind the client: the diagram-js engine, or injected ports. */
interface ClientEngine {
    readonly modeler: ModelerPort;
    readonly icons: IconPort;
    /** Loads the icon set the client is created with. */
    setUpIcons(icons: IconSetData): void;
    destroy(): void;
}

/** Where `on` and `off` send the callbacks of one host event. */
interface EventRoute<E extends EgonEventName> {
    subscribe(callback: EgonEventMap[E]): void;
    unsubscribe(callback: EgonEventMap[E]): void;
}

type EventRoutes = { readonly [E in EgonEventName]: EventRoute<E> };

function eventRoutes(
    modelerPort: ModelerPort,
    iconPort: IconPort,
): EventRoutes {
    return {
        "story.changed": {
            subscribe: (callback) => modelerPort.onStoryChanged(callback),
            unsubscribe: (callback) => modelerPort.offStoryChanged(callback),
        },
        "viewport.changed": {
            subscribe: (callback) => modelerPort.onViewportChanged(callback),
            unsubscribe: (callback) => modelerPort.offViewportChanged(callback),
        },
        "icons.changed": {
            subscribe: (callback) => iconPort.onIconsChanged(callback),
            unsubscribe: (callback) => iconPort.offIconsChanged(callback),
        },
        "labels.changed": {
            subscribe: (callback) => modelerPort.onLabelsChanged(callback),
            unsubscribe: (callback) => modelerPort.offLabelsChanged(callback),
        },
        "replay.changed": {
            subscribe: (callback) => modelerPort.onReplayChanged(callback),
            unsubscribe: (callback) => modelerPort.offReplayChanged(callback),
        },
        "import.repaired": {
            subscribe: (callback) => modelerPort.onImportRepaired(callback),
            unsubscribe: (callback) => modelerPort.offImportRepaired(callback),
        },
    };
}

/** Public entry point of the plugin: a facade over the modeler and icon ports. */
export class EgonClient {
    private destroyed = false;
    private readonly modelerPort: ModelerPort;
    private readonly iconPort: IconPort;
    private readonly eventRoutes: EventRoutes;

    private constructor(
        private readonly engine: ClientEngine,
        viewport?: ViewportData,
    ) {
        this.modelerPort = engine.modeler;
        this.iconPort = engine.icons;
        this.eventRoutes = eventRoutes(this.modelerPort, this.iconPort);
        if (viewport) {
            this.setViewport(viewport);
        }
    }

    /**
     * Creates a client rendering into `config.container`. On failure, anything
     * already created is destroyed and the original error is rethrown.
     *
     * @param additionalModules - extra diagram-js modules to register
     * @param ports - test-only; bypasses the diagram-js adapters, and no
     *   color picker opens.
     */
    static async create(
        config: EgonClientConfig,
        additionalModules: ModuleDeclaration[] = [],
        ports?: EgonClientPorts,
    ): Promise<EgonClient> {
        const engine = ports
            ? injectedEngine(ports)
            : await loadEngine(config, additionalModules);
        try {
            const client = new EgonClient(engine, config.viewport);
            if (config.initialIconSet) {
                engine.setUpIcons(config.initialIconSet);
            }
            return client;
        } catch (error) {
            safelyDestroy(engine);
            throw error;
        }
    }

    // --- Document Operations ---

    /**
     * Import a domain story document, loading the icons of its domain section.
     * Repairable damage is fixed and reported via `import.repaired`;
     * structurally invalid input is rejected atomically.
     */
    import(document: DomainStoryDocument): void {
        this.assertAlive();
        this.modelerPort.import(document);
    }

    export(): DomainStoryDocument {
        this.assertAlive();
        return this.modelerPort.export();
    }

    exportSVG(options?: SvgExportOptions): Promise<SvgExportResult> {
        // Rejects rather than throws: a host awaiting the export handles
        // every failure in one place.
        if (this.destroyed) return Promise.reject(destroyedError());
        return this.modelerPort.exportSVG(options);
    }

    exportPNG(options: PngExportOptions = {}): Promise<PngExportResult> {
        if (this.destroyed) return Promise.reject(destroyedError());
        return this.modelerPort.exportPNG(pngExportRequest(options));
    }

    // --- Event Subscription ---

    /**
     * Subscribe to an event. Idempotent per event and callback; one matching
     * {@link off} removes it. Throws a `TypeError` for an unknown event.
     */
    on<E extends EgonEventName>(event: E, callback: EgonEventMap[E]): void {
        this.assertAlive();
        this.routeOf(event).subscribe(callback);
    }

    /**
     * Unsubscribe, including a pending debounced delivery. Unknown callbacks
     * are ignored; throws a `TypeError` for an unknown event.
     */
    off<E extends EgonEventName>(event: E, callback: EgonEventMap[E]): void {
        this.assertAlive();
        this.routeOf(event).unsubscribe(callback);
    }

    private routeOf<E extends EgonEventName>(event: E): EventRoute<E> {
        // Strings and own keys only: a key lookup would convert
        // `["story.changed"]` to a known name, and an inherited name such as
        // `toString` is no event.
        if (
            typeof event !== "string" ||
            !Object.prototype.hasOwnProperty.call(this.eventRoutes, event)
        ) {
            throw new TypeError(`Unknown Egon event: ${String(event)}`);
        }
        return this.eventRoutes[event];
    }

    // --- Viewport Operations ---

    /** Returns a fresh object containing exactly `{ x, y, width, height }`. */
    getViewport(): ViewportData {
        this.assertAlive();
        return this.modelerPort.getViewport();
    }

    setViewport(viewport: ViewportData): void {
        this.assertAlive();
        this.modelerPort.setViewport(viewport);
    }

    /**
     * Fit the whole story into the visible canvas. Only the view changes: no
     * element moves and no `story.changed` fires.
     */
    fitToScreen(): void {
        this.assertAlive();
        this.modelerPort.fitToScreen();
    }

    // --- Icon Management ---

    /**
     * **Replaces** the selected icon set, like an import does: an omitted
     * category becomes empty. To merge, spread `getIcons()` into the new set.
     * Fires `story.changed` when it changes the icon set the export writes,
     * without an undo step (ADR ICO-6).
     */
    loadIcons(icons: Partial<IconSetData>): void {
        this.assertAlive();
        this.iconPort.loadIcons(icons);
    }

    /**
     * Add one icon. An existing name is replaced and matching shapes repaint.
     * Artwork is shared by name, so a selected same-name entry in the other
     * category refreshes too, without gaining membership there. Fires
     * `story.changed` when it changes the icon set the export writes, without
     * an undo step (ADR ICO-6).
     */
    addIcon(category: IconCategory, name: string, svg: string): void {
        this.assertAlive();
        this.iconPort.addIcon(category, name, svg);
    }

    /**
     * Fires `story.changed` when it changes the icon set the export writes,
     * without an undo step (ADR ICO-6).
     */
    removeIcon(category: IconCategory, name: string): void {
        this.assertAlive();
        this.iconPort.removeIcon(category, name);
    }

    getIcons(): IconSet {
        this.assertAlive();
        return this.iconPort.getIcons();
    }

    hasIcon(category: IconCategory, name: string): boolean {
        this.assertAlive();
        return this.iconPort.hasIcon(category, name);
    }

    getIconConfiguration(): IconConfiguration {
        this.assertAlive();
        return this.iconPort.getIconConfiguration();
    }

    /**
     * Reorders one selected category using an exact permutation. Fires
     * `story.changed` when it changes the icon set the export writes, without
     * an undo step (ADR ICO-6).
     */
    setIconOrder(category: IconCategory, names: readonly string[]): void {
        this.assertAlive();
        this.iconPort.setIconOrder(category, names);
    }

    // --- Label Dictionary ---

    getLabelDictionary(): LabelDictionary {
        this.assertAlive();
        return this.modelerPort.getLabelDictionary();
    }

    renameLabels(changes: LabelRenameBatch): readonly string[] {
        this.assertAlive();
        return this.modelerPort.renameLabels(changes);
    }

    // --- Headless Replay ---

    getReplayState(): ReplayState {
        this.assertAlive();
        return this.modelerPort.getReplayState();
    }

    startReplay(options?: ReplayStartOptions): ReplayState {
        this.assertAlive();
        return this.modelerPort.startReplay(options);
    }

    stopReplay(): ReplayState {
        this.assertAlive();
        return this.modelerPort.stopReplay();
    }

    nextReplayStep(): ReplayState {
        this.assertAlive();
        return this.modelerPort.nextReplayStep();
    }

    previousReplayStep(): ReplayState {
        this.assertAlive();
        return this.modelerPort.previousReplayStep();
    }

    seekReplayStep(index: number): ReplayState {
        this.assertAlive();
        return this.modelerPort.seekReplayStep(index);
    }

    setReplayShowGroups(value: boolean): ReplayState {
        this.assertAlive();
        return this.modelerPort.setReplayShowGroups(value);
    }

    // --- Lifecycle ---

    /**
     * Destroy the client and release its resources. Idempotent; every other
     * method throws afterwards, and the visual exports reject.
     */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        safelyDestroy(this.engine);
    }

    /**
     * The ports are torn down, so a later call would fail with whatever
     * error the dead canvas happens to raise, or act on it silently.
     */
    private assertAlive(): void {
        if (this.destroyed) throw destroyedError();
    }
}

function destroyedError(): Error {
    return new Error("EgonClient has been destroyed");
}

/** Loaded lazily: hosts injecting their own ports never load diagram-js. */
async function loadEngine(
    config: EgonClientConfig,
    additionalModules: ModuleDeclaration[],
): Promise<ClientEngine> {
    const { EditorEngine } = await import("../infrastructure/EditorEngine");
    return new EditorEngine(config.container, {
        width: config.width,
        height: config.height,
        additionalModules,
        textRenderer: config.textRenderer,
        colorPicker: await colorPickerOf(config),
    });
}

/** A host with a picker of its own, or none, never loads the built-in one. */
async function colorPickerOf(
    config: EgonClientConfig,
): Promise<ColorPickerProvider | false> {
    if (config.colorPicker === false) return false;
    if (config.colorPicker) return config.colorPicker;
    const { createDefaultColorPickerProvider } =
        await import("../infrastructure/color-picker/DefaultColorPickerProvider");
    return createDefaultColorPickerProvider(config.container);
}

function injectedEngine({
    modelerPort,
    iconPort,
}: EgonClientPorts): ClientEngine {
    return {
        modeler: modelerPort,
        icons: iconPort,
        // A host's own icon port gets the icons as an ordinary `loadIcons`.
        setUpIcons: (icons) => iconPort.loadIcons(icons),
        destroy: () => {
            safelyDestroy(iconPort);
            safelyDestroy(modelerPort);
        },
    };
}

function safelyDestroy(resource: { destroy(): void }): void {
    try {
        resource.destroy();
    } catch {
        // Creation preserves its original failure; destruction continues so a
        // faulty disposer cannot strand resources owned by later ports.
    }
}
