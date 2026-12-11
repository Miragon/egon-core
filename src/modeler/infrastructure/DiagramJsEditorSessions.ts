import type CommandStack from "diagram-js/lib/command/CommandStack";

import type {
    EditorSessionPort,
    SessionColorPicker,
    SessionCommandStack,
    SessionExporter,
    SessionGesture,
    SessionIconCatalog,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SessionStoryState,
    SessionViewport,
} from "../domain/ports/EditorSessionPort";
import type { FreeAreaInsets } from "../domain/model/FreeArea";
import type {
    IconDictionaryService,
    IconSetImportExportService,
} from "../../iconSet/service";
import type { DomainStoryPropertiesService } from "../service/DomainStoryPropertiesService";
import type {
    DomainStoryExportService,
    DomainStoryImportService,
} from "../../story/service";
import {
    prepareStoryDocument,
    type PreparedStoryDocument,
} from "../../story/domain/storyDocumentPreparation";
import type { ColorPickerCoordinator } from "./color-picker/ColorPickerCoordinator";
import { isCommandRunning } from "./command-stack/runningCommand";
import type { EditorSession, EditorSessionOwner } from "./EditorSessionOwner";
import { fireEditorEvent } from "./events/editorEvents";
import type { GestureTracker } from "./gesture/GestureTracker";
import type { DomainStoryInteractions } from "./interaction/DomainStoryInteractions";
import type { CanvasViewport } from "./viewport/CanvasViewport";

/** The view of one session's canvas, which survives a canvas without a size. */
export function canvasViewportOf(session: EditorSession): CanvasViewport {
    return session.diagram.get<CanvasViewport>("domainStoryCanvasViewport");
}

/** The editor sessions of one client as diagram-js injectors (ADR ARC-6). */
export class DiagramJsEditorSessions implements EditorSessionPort<
    EditorSession,
    PreparedStoryDocument
> {
    constructor(private readonly owner: EditorSessionOwner) {}

    active(): EditorSession {
        return this.owner.getActiveSession();
    }

    createCandidate(): EditorSession {
        return this.owner.createCandidate();
    }

    promote(candidate: EditorSession): EditorSession {
        return this.owner.promote(candidate);
    }

    dispose(session: EditorSession): void {
        this.owner.dispose(session);
    }

    clear(session: EditorSession): void {
        this.owner.clear(session);
    }

    renew(session: EditorSession): void {
        this.owner.renew(session);
    }

    importer(session: EditorSession): SessionImporter<PreparedStoryDocument> {
        const importService = session.diagram.get<DomainStoryImportService>(
            "domainStoryImportService",
        );
        const icons = session.diagram.get<IconSetImportExportService>(
            "domainStoryIconSetImportExportService",
        );
        return {
            prepare: (document) =>
                prepareStoryDocument(document, (documentIconSet) =>
                    icons.resolvableIconNames(documentIconSet),
                ),
            // The drawn elements take their records as they are, and
            // diagram-js writes into them, so each session gets a copy.
            materialize: (prepared) =>
                importService.materialize(structuredClone(prepared)),
        };
    }

    exporter(session: EditorSession): SessionExporter {
        const exportService = session.diagram.get<DomainStoryExportService>(
            "domainStoryExportService",
        );
        return { createDocument: () => exportService.createDocument() };
    }

    iconCatalog(session: EditorSession): SessionIconCatalog {
        const icons = session.diagram.get<IconDictionaryService>(
            "domainStoryIconDictionaryService",
        );
        return {
            readHostRegistrations: () => icons.hostRegistrations(),
            restoreHostRegistrations: (registrations) =>
                icons.restoreHostRegistrations(registrations),
        };
    }

    /** Setting and fitting the view are the host's view changes (ADR EDT-7). */
    viewport(session: EditorSession): SessionViewport & {
        fit(readInsets?: () => FreeAreaInsets | undefined): void;
    } {
        const viewport = canvasViewportOf(session);
        const interactions = session.diagram.get<DomainStoryInteractions>(
            "domainStoryInteractions",
        );
        return {
            get: () => viewport.read(),
            set: (shown) => {
                interactions.keepOpenThrough(() => viewport.show(shown));
            },
            fit: (readInsets) => {
                interactions.keepOpenThrough(() => viewport.fit(readInsets));
            },
        };
    }

    notifications(session: EditorSession): SessionNotifications {
        const { eventBus } = session;
        return {
            iconSetChanged: () =>
                fireEditorEvent(eventBus, "dst.config.changed", {}),
            importCommitted: () =>
                fireEditorEvent(eventBus, "dst.import.committed", {}),
            importRepaired: (removedConnections) =>
                fireEditorEvent(eventBus, "dst.import.repaired", {
                    removedConnections,
                }),
        };
    }

    colorPicker(session: EditorSession): SessionColorPicker {
        const coordinator = session.diagram.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
        return { cancelActive: () => coordinator.cancelActive() };
    }

    interaction(session: EditorSession): SessionInteraction {
        return session.diagram.get<DomainStoryInteractions>(
            "domainStoryInteractions",
        );
    }

    gesture(session: EditorSession): SessionGesture {
        const tracker = session.diagram.get<GestureTracker>("gestureTracker");
        return { cancelHeld: () => tracker.cancelHeld() };
    }

    storyState(session: EditorSession): SessionStoryState {
        const properties = session.diagram.get<DomainStoryPropertiesService>(
            "domainStoryPropertiesService",
        );
        const importService = session.diagram.get<DomainStoryImportService>(
            "domainStoryImportService",
        );
        return {
            read: () => ({
                importedVersion: properties.getVersion(),
            }),
            restore: ({ importedVersion }) =>
                importService.restoreImportedVersion(importedVersion),
        };
    }

    commandStack(session: EditorSession): SessionCommandStack {
        const commandStack = session.diagram.get<CommandStack>("commandStack");
        return { isRunning: () => isCommandRunning(commandStack) };
    }
}
