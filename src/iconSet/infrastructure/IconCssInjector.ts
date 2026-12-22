import type {
    IconStyle,
    IconStyleSheetPort,
} from "../domain/ports/IconStyleSheetPort";

/**
 * Declared here, not in the domain (it is a DOM type) nor on the service barrel
 * (a cross-feature edge for a single field).
 */
export interface IconStyleSheetConfig {
    styleElement?: HTMLStyleElement;
    scopeId?: string;
}

/**
 * The DOM/CSSOM half of {@link IconStyleSheetPort}. Node and scope are per
 * editor session (from `EditorSessionOwner`) and every rule is scoped to it, so
 * clients sharing one document may reuse icon class names.
 */
export class IconCssInjector implements IconStyleSheetPort {
    static $inject = ["config.domainStoryIconStyleSheet"];

    private readonly rulesByClass = new Map<string, string>();

    constructor(private readonly config?: IconStyleSheetConfig) {}

    addIconStyles(styles: readonly IconStyle[]): void {
        const styleElement = this.config?.styleElement;
        const scopeId = this.config?.scopeId;
        if (!styleElement || !scopeId) {
            return;
        }

        let changed = false;
        for (const { cssClassName, artwork } of styles) {
            const iconStyle = iconRule(scopeId, cssClassName, artwork);
            if (this.rulesByClass.get(cssClassName) !== iconStyle) {
                this.rulesByClass.set(cssClassName, iconStyle);
                changed = true;
            }
        }
        if (changed) {
            this.publish(styleElement);
        }
    }

    clearIconStyles(): void {
        this.rulesByClass.clear();
        const styleElement = this.config?.styleElement;
        if (styleElement) {
            this.publish(styleElement);
        }
    }

    private publish(styleElement: HTMLStyleElement): void {
        // `textContent`, unlike `.sheet`, works while detached, so the rules go
        // live whenever a host attaches the node.
        styleElement.textContent = Array.from(this.rulesByClass.values()).join(
            "\n",
        );
    }
}

function iconRule(
    scopeId: string,
    cssClassName: string,
    artwork: string,
): string {
    // Without width/height the mask scales consistently.
    const scalableSvg = artwork.replace(/<svg[^>]+>/, (match: string) => {
        return match.replace(/ (width|height)="[^"]*"/g, "");
    });

    const bytes = new TextEncoder().encode(scalableSvg);
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    const base64Src = btoa(binary);

    return `
            [data-egon-icon-scope="${scopeId}"] .${cssClassName}::before {
              mask-image: url('data:image/svg+xml;base64,${base64Src}');
            }
        `;
}
