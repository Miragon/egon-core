import {
    EgonClient,
    type EgonClientPorts,
    type IconPort,
    type LabelDictionaryPort,
    type ModelerPort,
    type ReplayPort,
    type StoryDocumentPort,
    type ViewportPort,
    type VisualExportPort,
} from "egon-core";

// Type-checked only, never run: a host test double written against the
// exported port types alone, so the package journey proves that the installed
// declarations accept it without the internal color-picker bridge (ADR API-1,
// ADR TST-3).
const unused = (): never => {
    throw new Error("not used by this double");
};

const storyDocument: StoryDocumentPort = {
    import: unused,
    export: unused,
    onStoryChanged: () => {},
    offStoryChanged: () => {},
    onImportRepaired: () => {},
    offImportRepaired: () => {},
};
// The main entry does not export the PNG request type; this is how a host
// names it.
type PngExportRequest = Parameters<VisualExportPort["exportPNG"]>[0];
const pngRequest: PngExportRequest = { scale: 2, padding: 0 };

const visualExport: VisualExportPort = {
    exportSVG: unused,
    exportPNG: unused,
};
const viewport: ViewportPort = {
    getViewport: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    setViewport: () => {},
    alignToOrigin: () => {},
    fitToScreen: () => {},
    onViewportChanged: () => {},
    offViewportChanged: () => {},
};
const labelDictionary: LabelDictionaryPort = {
    getLabelDictionary: () => ({ activities: [], workObjects: [] }),
    renameLabels: () => [],
    onLabelsChanged: () => {},
    offLabelsChanged: () => {},
};
const replay: ReplayPort = {
    getReplayState: unused,
    startReplay: unused,
    stopReplay: unused,
    nextReplayStep: unused,
    previousReplayStep: unused,
    seekReplayStep: unused,
    setReplayShowGroups: unused,
    onReplayChanged: () => {},
    offReplayChanged: () => {},
};
const modelerPort: ModelerPort = {
    ...storyDocument,
    ...visualExport,
    ...viewport,
    ...labelDictionary,
    ...replay,
    destroy: () => {},
};
const iconPort: IconPort = {
    loadIcons: () => {},
    addIcon: () => {},
    removeIcon: () => {},
    getIcons: () => ({ actors: {}, workObjects: {} }),
    getIconConfiguration: unused,
    setIconOrder: () => {},
    hasIcon: () => false,
    onIconsChanged: () => {},
    offIconsChanged: () => {},
    destroy: () => {},
};

const legacyDouble: ModelerPort = {
    ...modelerPort,
    // @ts-expect-error The color-picker bridge left ModelerPort.
    confirmPickedColor: unused,
};
const portsWithBridge: EgonClientPorts = {
    modelerPort,
    iconPort,
    // @ts-expect-error Injected ports cannot carry the internal bridge.
    colorPickerBridge: undefined,
};
// @ts-expect-error No public type names the internal bridge.
type InternalBridge = EgonClientPorts["colorPickerBridge"];

const ports: EgonClientPorts = { modelerPort, iconPort };
export const hostDoubleClient = EgonClient.create(
    { container: document.createElement("div") },
    [],
    ports,
);
export type { InternalBridge };
export { legacyDouble, pngRequest, portsWithBridge };
