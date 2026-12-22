/**
 * The icon service decides which CSS class an icon maps to, not how it becomes
 * a live rule. Implemented in infrastructure and injected as
 * `domainStoryIconStyleSheet`.
 */
export interface IconStyleSheetPort {
    /**
     * Adds or replaces the rule of each style, and writes the stylesheet at
     * most once per call and not at all when no rule changes, so an icon set
     * of n icons costs one write instead of n rewrites (ADR ARC-11). A class
     * added again keeps its place among the rules.
     */
    addIconStyles(styles: readonly IconStyle[]): void;

    /**
     * Removes every rule, so the stylesheet shows only what is added after
     * it, as a new editor session's does.
     */
    clearIconStyles(): void;
}

export interface IconStyle {
    /** Already computed: the prefix plus the sanitized icon name. */
    readonly cssClassName: string;
    readonly artwork: string;
}
