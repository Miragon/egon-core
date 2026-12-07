import type { EgonClient } from "./EgonClient";
import type { CollaborativeExtensionPorts } from "../domain/ports/CollaborativeEnginePort";
import { pngExportRequest } from "./pngExportRequest";

/**
 * What a collaborative client offers beyond the contract: `EgonClient`'s
 * methods for icons, the label dictionary, replay and visual export. No
 * import, export, `on`, `off` or `destroy`, so a host cannot bypass the
 * client's import queue or its change delivery (ADR API-4).
 */
export type CollaborativeExtensions = Pick<
    EgonClient,
    | "loadIcons"
    | "addIcon"
    | "removeIcon"
    | "getIcons"
    | "hasIcon"
    | "getIconConfiguration"
    | "setIconOrder"
    | "getLabelDictionary"
    | "renameLabels"
    | "getReplayState"
    | "startReplay"
    | "stopReplay"
    | "nextReplayStep"
    | "previousReplayStep"
    | "seekReplayStep"
    | "setReplayShowGroups"
    | "exportSVG"
    | "exportPNG"
>;

/**
 * The extensions over the ports that `ports` hands out at each call, which
 * throws while the client has no engine. A frozen object of closures, so a
 * host reaches nothing beyond the picked methods, also not at runtime. A
 * visual export rejects instead of throwing, as it returns a Promise.
 */
export function collaborativeExtensions(
    ports: () => CollaborativeExtensionPorts,
): CollaborativeExtensions {
    const extensions: CollaborativeExtensions = {
        loadIcons: (icons) => ports().icons.loadIcons(icons),
        addIcon: (category, name, svg) =>
            ports().icons.addIcon(category, name, svg),
        removeIcon: (category, name) =>
            ports().icons.removeIcon(category, name),
        getIcons: () => ports().icons.getIcons(),
        hasIcon: (category, name) => ports().icons.hasIcon(category, name),
        getIconConfiguration: () => ports().icons.getIconConfiguration(),
        setIconOrder: (category, names) =>
            ports().icons.setIconOrder(category, names),
        getLabelDictionary: () => ports().labels.getLabelDictionary(),
        renameLabels: (changes) => ports().labels.renameLabels(changes),
        getReplayState: () => ports().replay.getReplayState(),
        startReplay: (options) => ports().replay.startReplay(options),
        stopReplay: () => ports().replay.stopReplay(),
        nextReplayStep: () => ports().replay.nextReplayStep(),
        previousReplayStep: () => ports().replay.previousReplayStep(),
        seekReplayStep: (index) => ports().replay.seekReplayStep(index),
        setReplayShowGroups: (value) =>
            ports().replay.setReplayShowGroups(value),
        exportSVG: (options) =>
            settled(() => ports().visualExport.exportSVG(options)),
        exportPNG: (options = {}) =>
            settled(() =>
                ports().visualExport.exportPNG(pngExportRequest(options)),
            ),
    };
    return Object.freeze(extensions);
}

function settled<T>(start: () => Promise<T>): Promise<T> {
    try {
        return start();
    } catch (error) {
        return Promise.reject(error);
    }
}
