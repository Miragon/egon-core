/**
 * Icon names become palette/context-pad class names, and characters with CSS
 * meaning would break the selector: anything outside [a-zA-Z0-9_-] becomes "_",
 * a leading digit (or "-<digit>") gets a "_" prefix, and the result is
 * lowercased.
 */
export function sanitizeForCss(name: string): string {
    return name
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .replace(/^(-?\d)/, "_$1")
        .toLowerCase();
}
