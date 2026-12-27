import type { ModuleDeclaration } from "didi";

import { DomainStoryContextPad } from "../context-pad/DomainStoryContextPad";
import { PolicyBoundPalette } from "../palette/PolicyBoundPalette";

/**
 * The palette of an editor session that never edits: it takes entries and
 * marks tools as every palette does, for the modules that rely on the
 * service, but in an element that is never in the page (ADR API-4).
 */
class DetachedPalette extends PolicyBoundPalette {
    private parentOutsideThePage?: HTMLElement;

    /** diagram-js's hook for where the palette goes. */
    protected _getParentContainer(): HTMLElement {
        this.parentOutsideThePage ??= document.createElement("div");
        return this.parentOutsideThePage;
    }
}

/** The context pad of such a session; it never opens (ADR EDT-11). */
class DetachedContextPad extends DomainStoryContextPad {
    /** diagram-js's hook, called by its constructor. */
    protected _createContainer(): HTMLElement {
        return document.createElement("div");
    }
}

/** Goes after the host's modules, so none of them brings the chrome back. */
export const withoutEditingChromeModule: ModuleDeclaration = {
    palette: ["type", DetachedPalette],
    contextPad: ["type", DetachedContextPad],
};
