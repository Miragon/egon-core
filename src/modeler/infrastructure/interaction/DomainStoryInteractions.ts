import type {
    SessionInteraction,
    SuspendedInteraction,
} from "../../domain/ports/EditorSessionPort";
import type { DomainStoryLabelEditingProvider } from "../labeling/DomainStoryLabelEditingProvider";
import type { DomainStoryPopupService } from "../popup/DomainStoryPopupService";

/**
 * The interaction the user has open in one editor session, the label editor
 * or the activity popup, and the host's view changes that must never commit
 * it (ADR EDT-7).
 */
export class DomainStoryInteractions implements SessionInteraction {
    static $inject: string[] = [
        "domainStoryLabelEditingProvider",
        "domainStoryNumberingUi",
    ];

    constructor(
        private readonly labelEditor: DomainStoryLabelEditingProvider,
        private readonly activityPopup: DomainStoryPopupService,
    ) {}

    suspend(): SuspendedInteraction | undefined {
        return this.labelEditor.suspend() ?? this.activityPopup.suspend();
    }

    resume(interaction: SuspendedInteraction): void {
        if (interaction.interaction === "labelEditor") {
            this.labelEditor.resume(interaction);
        } else {
            this.activityPopup.resume(interaction);
        }
    }

    /**
     * Runs a view change the user did not make: the host's, or a view the
     * editor kept or waited for while its canvas had no size. The open
     * interaction is closed around it, so the user's own scroll or zoom,
     * which commits the label editor, cannot be mistaken for it, and reopened
     * where its element now lies, with its input.
     */
    keepOpenThrough(viewChange: () => void): void {
        const suspended = this.suspend();
        try {
            viewChange();
        } finally {
            if (suspended) {
                this.resume(suspended);
            }
        }
    }
}
