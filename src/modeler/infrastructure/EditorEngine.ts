import type { ModuleDeclaration } from "didi";

import type { DomainStoryTextRendererConfig } from "../domain";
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
import { postCommitErrorReporter } from "./postCommitErrorReporter";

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
    private readonly colorPicker?: ColorPickerController;
    private destroyed = false;

    constructor(container: HTMLElement, options: EditorEngineOptions) {
        this.sessionOwner = new EditorSessionOwner(
            container,
            options.width ?? "100%",
            options.height ?? "100%",
            options.additionalModules,
            options.textRenderer,
            options.colorPicker !== false,
        );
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
