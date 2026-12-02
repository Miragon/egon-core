/** What a booted editor leaves in the document until it is destroyed. */
const EDITOR_NODES = ".djs-container, [data-egon-icons-css]";

/**
 * Removes the editor nodes left in `root` and describes each one. Removing
 * them keeps one forgotten `cleanup()` from failing every spec after it.
 */
export function takeLeakedEditorNodes(root: ParentNode): string[] {
    return Array.from(root.querySelectorAll<HTMLElement>(EDITOR_NODES)).map(
        (node) => {
            node.remove();
            return describeNode(node);
        },
    );
}

function describeNode(node: HTMLElement): string {
    const marker = node.hasAttribute("data-egon-icons-css")
        ? "data-egon-icons-css"
        : `class=${node.className}`;
    return `<${node.localName} ${marker}>`;
}
