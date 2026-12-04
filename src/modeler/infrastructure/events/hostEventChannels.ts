import type { IconSet } from "../../../iconSet/domain/IconTypes";
import type { LabelDictionary } from "../../../labelDictionary/domain/LabelDictionary";
import type { ReplayState } from "../../../story/domain/replay";
import { Viewport, type ViewportData } from "../../domain";
import type {
    ColorPickerClosedData,
    ColorPickerRequestData,
    ImportRepairData,
} from "../../domain/ports";
import type { EditorEventMap } from "./editorEvents";
import type { HostEventChannel } from "./HostEventHub";

function channel<Callback, Event = unknown>(
    definition: HostEventChannel<Callback, Event>,
): HostEventChannel<Callback, Event> {
    return definition;
}

/** The host events of the modeler port, derived from one editor session. */
export function modelerHostEventChannels(readLabels: () => LabelDictionary) {
    return {
        // An icon-set edit changes the story document too (ADR ICO-6).
        "story.changed": channel<() => void>({
            triggers: ["commandStack.changed", "dst.iconSet.edited"],
            debounced: true,
            connect: (callback) => ({ deliver: () => callback() }),
        }),
        "viewport.changed": channel<
            (viewport: ViewportData) => void,
            EditorEventMap["canvas.viewbox.changed"]
        >({
            triggers: ["canvas.viewbox.changed"],
            debounced: true,
            connect: (callback) => ({
                deliver: (event) =>
                    callback(
                        Viewport.fromPlainObject(event.viewbox).toPlainObject(),
                    ),
            }),
        }),
        // Undebounced: fires at most once per import, and must arrive before
        // the import returns (ADR API-2).
        "import.repaired": channel<
            (repair: ImportRepairData) => void,
            EditorEventMap["dst.import.repaired"]
        >({
            triggers: ["dst.import.repaired"],
            debounced: false,
            connect: (callback) => ({
                // Only ids cross the port, never the element records.
                deliver: (event) =>
                    callback({
                        removedConnectionIds: (
                            event.removedConnections ?? []
                        ).map((connection) => connection.id),
                    }),
            }),
        }),
        "labels.changed": channel<(labels: LabelDictionary) => void>({
            triggers: ["commandStack.changed", "dst.import.committed"],
            debounced: false,
            connect: (callback) => {
                let last = JSON.stringify(readLabels());
                return {
                    deliver: (_event, trigger) => {
                        const labels = readLabels();
                        const next = JSON.stringify(labels);
                        // A committed import always reports, so a host can
                        // replace a label dictionary view it built for the old story.
                        if (trigger !== "dst.import.committed" && next === last)
                            return;
                        last = next;
                        callback(labels);
                    },
                    rebase: () => {
                        last = JSON.stringify(readLabels());
                    },
                };
            },
        }),
        "replay.changed": channel<(state: ReplayState) => void, ReplayState>({
            triggers: [],
            debounced: false,
            connect: (callback) => ({
                deliver: (state) => callback({ ...state }),
            }),
        }),
        "colorPicker.requested": channel<
            (request: ColorPickerRequestData) => void,
            EditorEventMap["dst.colorPicker.requested"]
        >({
            triggers: ["dst.colorPicker.requested"],
            debounced: false,
            connect: (callback) => ({
                deliver: (event) =>
                    callback({
                        requestId: event.requestId,
                        elementIds: [...event.elementIds],
                        color: event.color,
                        anchor: {
                            x: Number(event.anchor?.x ?? 0),
                            y: Number(event.anchor?.y ?? 0),
                        },
                    }),
            }),
        }),
        "colorPicker.closed": channel<
            (closed: ColorPickerClosedData) => void,
            EditorEventMap["dst.colorPicker.closed"]
        >({
            triggers: ["dst.colorPicker.closed"],
            debounced: false,
            connect: (callback) => ({
                deliver: (event) => callback({ requestId: event.requestId }),
            }),
        }),
    };
}

/** The host event of the icon port, derived from one editor session. */
export function iconHostEventChannels(readIcons: () => IconSet) {
    return {
        "icons.changed": channel<(icons: IconSet) => void>({
            triggers: ["dst.config.changed"],
            debounced: true,
            connect: (callback) => ({ deliver: () => callback(readIcons()) }),
        }),
    };
}
