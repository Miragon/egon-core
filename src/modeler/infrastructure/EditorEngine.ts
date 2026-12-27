import type { ModuleDeclaration } from "didi";

import type { DomainStoryTextRendererConfig } from "../domain";
import { ReadOnlyLock } from "../domain/model/ReadOnlyLock";
import type { IconSetData } from "../../iconSet/domain/IconTypes";
import { ColorPickerController } from "../service/ColorPickerController";
import type { ColorPickerProvider } from "../service/ColorPickerProvider";
import { DiagramJsIconAdapter } from "./DiagramJsIconAdapter";
import { DiagramJsModelerAdapter } from "./DiagramJsModelerAdapter";
import {
    EditorSessionOwner,
    type EditorSession,
    type SessionChangeListener,
} from "./EditorSessionOwner";
import { fireEditorEvent } from "./events/editorEvents";
import { postCommitErrorReporter } from "./postCommitErrorReporter";
import { reachEveryListener } from "./reachEveryListener";
import type { ReadOnlyGuard } from "./read-only/ReadOnlyGuard";

export interface EditorEngineOptions {
    /** A CSS length; the container's whole width by default. */
    readonly width?: string;
    /** A CSS length; the container's whole height by default. */
    readonly height?: string;
    /** Extra diagram-js modules for every editor session. */
    readonly additionalModules?: ModuleDeclaration[];
    readonly textRenderer?: DomainStoryTextRendererConfig;
    /** `false` also takes the color entry off the context pad. */
    readonly colorPicker: ColorPickerProvider | false;
    /** Whether the first editor session starts read-only; not by default. */
    readonly readOnly?: boolean;
}

/**
 * The editor behind one client: both facades and the test harness put their
 * interface on this one assembly, which is the only place that knows how the
 * editor sessions, the modeler port, the icon port and the color picker
 * belong together and in which order they go (ADR ARC-6). What holds for the
 * client across every editor session is handed to the sessions here.
 */
export class EditorEngine {
    readonly modeler: DiagramJsModelerAdapter;
    readonly icons: DiagramJsIconAdapter;
    private readonly sessionOwner: EditorSessionOwner;
    private readonly readOnlyLock: ReadOnlyLock;
    private readonly colorPicker?: ColorPickerController;
    private destroyed = false;

    constructor(container: HTMLElement, options: EditorEngineOptions) {
        const readOnlyLock = new ReadOnlyLock(options.readOnly ?? false);
        this.readOnlyLock = readOnlyLock;
        this.sessionOwner = new EditorSessionOwner(
            container,
            options.width ?? "100%",
            options.height ?? "100%",
            options.additionalModules,
            options.textRenderer,
            options.colorPicker !== false,
            Object.freeze({
                get current(): boolean {
                    return readOnlyLock.readOnly;
                },
            }),
        );
        this.sessionOwner.onSessionChanged(({ current }) => {
            if (readOnlyGuardOf(current).missedAChange()) {
                announceReadOnly(current, readOnlyLock.readOnly);
            }
        });
        try {
            this.modeler = new DiagramJsModelerAdapter(this.sessionOwner);
            this.icons = new DiagramJsIconAdapter(this.sessionOwner);
            if (options.colorPicker) {
                this.colorPicker = new ColorPickerController(
                    this.modeler,
                    options.colorPicker,
                    postCommitErrorReporter,
                );
            }
        } catch (error) {
            // No one gets an engine to destroy, and what was put on the
            // sessions so far listens only to them. The cleanup's errors add
            // nothing to the failure.
            this.sessionOwner.destroy(() => {});
            throw error;
        }
    }

    /** The session the user sees; an import may replace it (ADR ARC-8). */
    liveSession(): EditorSession {
        return this.sessionOwner.getActiveSession();
    }

    /**
     * Hears each announcement that the live session was replaced or drawn
     * again in place, after the host's subscriptions and the replay have
     * followed it. Returns the unsubscribe.
     */
    onSessionChanged(listener: SessionChangeListener): () => void {
        return this.sessionOwner.onSessionChanged(listener);
    }

    /**
     * Holds at once in every editor session, also in one an import builds
     * later (ADR EDT-11). Then what the user has open or holds on the live
     * session goes, and its extension modules hear of the change; a module
     * that fails keeps no other from hearing it.
     */
    setReadOnly(readOnly: boolean): void {
        this.readOnlyLock.changeTo(readOnly, (changedTo) =>
            announceReadOnly(this.liveSession(), changedTo),
        );
    }

    /**
     * Loads the icon set the client is created with, which is part of
     * setting up the editor, so no story change follows (ADR ICO-6).
     */
    setUpIcons(icons: Partial<IconSetData>): void {
        this.icons.setUpIcons(icons);
    }

    /**
     * Lets go of everything, also when a step fails, and then throws the
     * first failure. Errors of the live session's own cleanup go to
     * `reportCleanupError`, by default the post-commit error reporter.
     */
    destroy(reportCleanupError?: (error: unknown) => void): void {
        if (this.destroyed) return;
        this.destroyed = true;
        const failures: unknown[] = [];
        // The picker answers through the modeler port, and both ports read
        // the live session, which therefore goes last.
        for (const step of [
            () => this.colorPicker?.destroy(),
            () => this.icons.destroy(),
            () => this.modeler.destroy(),
            () => this.sessionOwner.destroy(reportCleanupError),
        ]) {
            try {
                step();
            } catch (error) {
                failures.push(error);
            }
        }
        if (failures.length > 0) throw failures[0];
    }
}

function readOnlyGuardOf({ diagram }: EditorSession): ReadOnlyGuard {
    return diagram.get<ReadOnlyGuard>("readOnlyGuard");
}

function announceReadOnly(session: EditorSession, readOnly: boolean): void {
    const { eventBus } = session;
    reachEveryListener(eventBus, () =>
        readOnlyGuardOf(session).follow(readOnly),
    );
    reachEveryListener(eventBus, () =>
        fireEditorEvent(eventBus, "dst.readOnly.changed", { readOnly }),
    );
}
