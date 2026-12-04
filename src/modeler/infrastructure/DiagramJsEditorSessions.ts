import type {
    EditorSessionPort,
    SessionColorPicker,
    SessionExporter,
    SessionIconCatalog,
    SessionImporter,
    SessionNotifications,
    SessionViewport,
} from "../domain/ports/EditorSessionPort";
import { Viewport } from "../domain";
import type { IconDictionaryService } from "../../iconSet/service";
import type {
    DomainStoryExportService,
    DomainStoryImportService,
    PreparedImport,
} from "../../story/service";
import type { ColorPickerCoordinator } from "./color-picker/ColorPickerCoordinator";
import type { EditorSession, EditorSessionOwner } from "./EditorSessionOwner";
import { fireEditorEvent } from "./events/editorEvents";

/** The editor sessions of one client as diagram-js injectors (ADR ARC-6). */
export class DiagramJsEditorSessions implements EditorSessionPort<
    EditorSession,
    PreparedImport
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

    importer(session: EditorSession): SessionImporter<PreparedImport> {
        const importService = session.diagram.get<DomainStoryImportService>(
            "domainStoryImportService",
        );
        return {
            prepare: (document) => importService.prepare(document),
            materialize: (prepared) => importService.materialize(prepared),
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

    viewport(session: EditorSession): SessionViewport {
        return {
            get: () =>
                Viewport.fromPlainObject(
                    session.canvas.viewbox(),
                ).toPlainObject(),
            set: (viewport) => {
                session.canvas.viewbox(viewport);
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
}
