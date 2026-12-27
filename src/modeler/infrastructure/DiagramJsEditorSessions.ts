import type CommandStack from "diagram-js/lib/command/CommandStack";

import type {
    EditorSessionPort,
    HandedOn,
    NewSessionDrawing,
    SessionColorPicker,
    SessionDrawing,
    SessionExporter,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SessionSnapshot,
    SessionStoryState,
    StillSession,
    Stillness,
    SuspendedInteraction,
} from "../domain/ports/EditorSessionPort";
import type { FreeAreaInsets } from "../domain/model/FreeArea";
import type { ViewportData } from "../domain/model/Viewport";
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
import { reachEveryListener } from "./reachEveryListener";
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

    drawInNewSession(
        drawing: NewSessionDrawing<PreparedStoryDocument>,
    ): EditorSession {
        const session = this.owner.createCandidate(drawing.purpose);
        try {
            this.draw(session, drawing);
            return session;
        } catch (failure) {
            // The owner reports what fails in the session's cleanup, so the
            // caller gets the failure of the drawing.
            this.owner.dispose(session);
            throw failure;
        }
    }

    promote(candidate: EditorSession): EditorSession {
        return this.owner.promote(candidate);
    }

    dispose(session: EditorSession): void {
        this.owner.dispose(session);
    }

    holdStill(session: EditorSession): Stillness<EditorSession> {
        const failures: unknown[] = [];
        const attempt = (step: () => void): boolean => {
            try {
                step();
                return true;
            } catch (failure) {
                failures.push(failure);
                return false;
            }
        };
        const cancelled = attempt(() =>
            session.diagram.get<GestureTracker>("gestureTracker").cancelHeld(),
        );
        let suspended: SuspendedInteraction | undefined;
        const suspendedAll = attempt(() => {
            suspended = session.diagram
                .get<DomainStoryInteractions>("domainStoryInteractions")
                .suspend();
        });
        let commandRunning = true;
        const checked =
            cancelled &&
            suspendedAll &&
            attempt(() => {
                commandRunning = isCommandRunning(
                    session.diagram.get<CommandStack>("commandStack"),
                );
            });
        return {
            suspended,
            still:
                checked && !commandRunning
                    ? ({ session } as StillSession<EditorSession>)
                    : undefined,
            failures,
        };
    }

    drawInPlace(
        { session }: StillSession<EditorSession>,
        drawing: SessionDrawing<PreparedStoryDocument>,
    ): void {
        this.owner.clear(session);
        this.draw(session, drawing);
    }

    announce(live: EditorSession): void {
        this.owner.announce(live);
    }

    handOn(session: EditorSession): HandedOn {
        return {
            hostRegistrations: session.diagram
                .get<IconDictionaryService>("domainStoryIconDictionaryService")
                .hostRegistrations(),
            viewport: canvasViewportOf(session).read(),
        };
    }

    snapshot(session: EditorSession): SessionSnapshot {
        return {
            document: this.exporter(session).createDocument(),
            ...this.handOn(session),
            state: {
                importedVersion: session.diagram
                    .get<DomainStoryPropertiesService>(
                        "domainStoryPropertiesService",
                    )
                    .getVersion(),
            },
        };
    }

    importer(session: EditorSession): SessionImporter<PreparedStoryDocument> {
        const icons = session.diagram.get<IconSetImportExportService>(
            "domainStoryIconSetImportExportService",
        );
        return {
            prepare: (document) =>
                prepareStoryDocument(document, (documentIconSet) =>
                    icons.resolvableIconNames(documentIconSet),
                ),
        };
    }

    exporter(session: EditorSession): SessionExporter {
        const exportService = session.diagram.get<DomainStoryExportService>(
            "domainStoryExportService",
        );
        return { createDocument: () => exportService.createDocument() };
    }

    /** Setting and fitting the view are the host's view changes (ADR EDT-7). */
    viewport(session: EditorSession): {
        /**
         * Shows the viewport, or keeps it until the canvas has a size.
         * Throws a `TypeError` for a viewport without a finite position and
         * a positive, finite size.
         */
        set(viewport: ViewportData): void;
        fit(readInsets?: () => FreeAreaInsets | undefined): void;
    } {
        const viewport = canvasViewportOf(session);
        const interactions = session.diagram.get<DomainStoryInteractions>(
            "domainStoryInteractions",
        );
        return {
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
        // A disposed session's bus has no listener left.
        return {
            importStarted: () =>
                reachEveryListener(eventBus, () =>
                    fireEditorEvent(eventBus, "import.render.start", {}),
                ),
            importDone: (outcome) =>
                reachEveryListener(eventBus, () =>
                    fireEditorEvent(eventBus, "import.done", outcome),
                ),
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
        const interactions = session.diagram.get<DomainStoryInteractions>(
            "domainStoryInteractions",
        );
        return {
            resume: (interaction) => {
                this.owner.requireUndisposed(session);
                interactions.resume(interaction);
            },
        };
    }

    storyState(session: EditorSession): SessionStoryState {
        const importService = session.diagram.get<DomainStoryImportService>(
            "domainStoryImportService",
        );
        return {
            restore: ({ importedVersion }) => {
                this.owner.requireUndisposed(session);
                importService.restoreImportedVersion(importedVersion);
            },
        };
    }

    /**
     * Draws into a session that shows nothing: the host's registrations
     * first (ADR ICO-7), then a copy of the story, because the drawn
     * elements take their records as they are and diagram-js writes into
     * them, then the view. The icon set changes with the story, so the
     * palette draws it again once the story is on the canvas.
     */
    private draw(
        session: EditorSession,
        {
            story,
            hostRegistrations,
            viewport,
        }: SessionDrawing<PreparedStoryDocument>,
    ): void {
        session.diagram
            .get<IconDictionaryService>("domainStoryIconDictionaryService")
            .restoreHostRegistrations(hostRegistrations);
        session.diagram
            .get<DomainStoryImportService>("domainStoryImportService")
            .materialize(structuredClone(story));
        fireEditorEvent(session.eventBus, "dst.config.changed", {});
        if (viewport) this.viewport(session).set(viewport);
    }
}
