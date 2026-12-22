/** The icon names of one palette, in order, on each side of a merge. */
export interface PaletteOrders {
    readonly base: readonly string[];
    readonly external: readonly string[];
    readonly draft: readonly string[];
}

/**
 * The palette order of a merged icon set (ADR ICO-3, ADR DOC-7): the order
 * of the side that reordered, or the draft's, with the other side's new
 * icons after the icon that precedes them there, and only the icons in
 * `mergedNames`. Undefined when both sides reordered differently. Linear in
 * the icons (ADR ARC-11).
 */
export function mergePaletteOrder(
    orders: PaletteOrders,
    mergedNames: ReadonlySet<string>,
): string[] | undefined {
    const externalReordered = !sameRelativeOrder(orders.base, orders.external);
    const draftReordered = !sameRelativeOrder(orders.base, orders.draft);
    if (
        externalReordered &&
        draftReordered &&
        !sameRelativeOrder(orders.external, orders.draft)
    ) {
        return undefined;
    }
    const [leading, following] =
        externalReordered && !draftReordered
            ? [orders.external, orders.draft]
            : [orders.draft, orders.external];
    const leadingNames = new Set(leading);
    // Every merged icon of `following` ends up in the order, so the icon a
    // new one follows is the last merged one before it. Each such icon is
    // followed by at most one new icon, which the order puts right after it.
    const newIconAfter = new Map<string | undefined, string>();
    let predecessor: string | undefined;
    for (const name of following) {
        if (!mergedNames.has(name)) continue;
        if (!leadingNames.has(name)) newIconAfter.set(predecessor, name);
        predecessor = name;
    }
    const order: string[] = [];
    const appendNewIconsAfter = (name: string | undefined): void => {
        for (let next = newIconAfter.get(name); next !== undefined;) {
            order.push(next);
            next = newIconAfter.get(next);
        }
    };
    appendNewIconsAfter(undefined);
    for (const name of leading) {
        if (!mergedNames.has(name)) continue;
        order.push(name);
        appendNewIconsAfter(name);
    }
    return order;
}

/** Whether the names both lists hold come in the same order in both. */
function sameRelativeOrder(
    left: readonly string[],
    right: readonly string[],
): boolean {
    const inLeft = new Set(left);
    const inRight = new Set(right);
    const sharedInRightOrder = right.filter((name) => inLeft.has(name));
    return left
        .filter((name) => inRight.has(name))
        .every((name, index) => name === sharedInRightOrder[index]);
}
