import type { TextSelection } from "../../domain/ports/EditorSessionPort";

interface DomPoint {
    readonly node: Node;
    readonly offset: number;
}

/**
 * The selection inside a label editor's content as offsets into its text,
 * `undefined` when the editor does not have the focus. A line break counts
 * as one character, as in the content's `innerText`.
 */
export function readContentSelection(
    content: HTMLElement,
): TextSelection | undefined {
    const selection = content.ownerDocument.getSelection();
    const { anchorNode, focusNode } = selection ?? {};
    if (
        content.ownerDocument.activeElement !== content ||
        !selection ||
        !anchorNode ||
        !focusNode ||
        !content.contains(anchorNode) ||
        !content.contains(focusNode)
    ) {
        return undefined;
    }
    return {
        anchor: textOffset(content, {
            node: anchorNode,
            offset: selection.anchorOffset,
        }),
        focus: textOffset(content, {
            node: focusNode,
            offset: selection.focusOffset,
        }),
    };
}

/**
 * Puts the caret or the selection back into a label editor's content, at
 * most at the end of its text; without a selection, the caret goes to the
 * end, as diagram-js puts it on opening.
 */
export function restoreContentSelection(
    content: HTMLElement,
    selection: TextSelection | undefined,
): void {
    const end = textOffset(content, {
        node: content,
        offset: content.childNodes.length,
    });
    const anchor = pointAt(content, Math.min(selection?.anchor ?? end, end));
    const focus = pointAt(content, Math.min(selection?.focus ?? end, end));
    content.ownerDocument
        .getSelection()
        ?.setBaseAndExtent(
            anchor.node,
            anchor.offset,
            focus.node,
            focus.offset,
        );
}

function textOffset(content: HTMLElement, point: DomPoint): number {
    const range = content.ownerDocument.createRange();
    range.selectNodeContents(content);
    range.setEnd(point.node, point.offset);
    const before = range.cloneContents();
    return (
        (before.textContent ?? "").length + before.querySelectorAll("br").length
    );
}

function pointAt(content: HTMLElement, offset: number): DomPoint {
    const walker = content.ownerDocument.createTreeWalker(
        content,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    );
    let remaining = offset;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.TEXT_NODE) {
            const length = (node as Text).length;
            if (remaining <= length) {
                return { node, offset: remaining };
            }
            remaining -= length;
        } else if (node.nodeName === "BR") {
            if (remaining === 0) {
                const parent = node.parentNode!;
                return {
                    node: parent,
                    offset: Array.prototype.indexOf.call(
                        parent.childNodes,
                        node,
                    ),
                };
            }
            remaining -= 1;
        }
    }
    return { node: content, offset: content.childNodes.length };
}
