import type { LabelCategory, LabelRenameBatch } from "./LabelDictionary";
import type { LabelChange, LabeledElement } from "./labeledElement";

/**
 * The labels a host offers for editing and suggestion: each distinct label
 * once per category, sorted for reading. The exact text is the key, so
 * labels that differ only in case stay apart.
 */
export function labelDictionaryOf(elements: readonly LabeledElement[]): {
    readonly activities: readonly string[];
    readonly workObjects: readonly {
        readonly label: string;
        readonly iconName: string;
    }[];
} {
    const activities = new Set<string>();
    const workObjects = new Map<string, string>();
    for (const element of elements) {
        const label = element.label;
        if (!belongsInLabelDictionary(label)) continue;
        if (element.category === "activity") {
            activities.add(label);
        } else if (!workObjects.has(label)) {
            workObjects.set(label, element.iconName);
        }
    }
    return {
        activities: [...activities].sort(compareLabels),
        workObjects: [...workObjects]
            .sort(([left], [right]) => compareLabels(left, right))
            .map(([label, iconName]) => ({ label, iconName })),
    };
}

/** The work object labels to suggest, in the order they appear. */
export function workObjectLabels(
    elements: readonly LabeledElement[],
): readonly string[] {
    const labels = new Set<string>();
    for (const element of elements) {
        if (
            element.category === "workObject" &&
            belongsInLabelDictionary(element.label)
        ) {
            labels.add(element.label);
        }
    }
    return [...labels];
}

/**
 * The changes a rename batch makes, resolved against the snapshot alone, so
 * that swaps and chains rename each element at most once. The whole batch is
 * validated before any element is read.
 */
export function resolveRename(
    elements: readonly LabeledElement[],
    batch: LabelRenameBatch,
): readonly LabelChange[] {
    const replacements = replacementsOf(batch);
    const changes: LabelChange[] = [];
    for (const element of elements) {
        // An element without a label is in no label dictionary, so no host
        // can mean it, even with an entry whose original label is missing.
        if (typeof element.label !== "string") continue;
        const label = replacements[element.category].get(element.label);
        if (label !== undefined && label !== element.label) {
            changes.push({ elementId: element.id, label });
        }
    }
    return changes;
}

type Replacements = Readonly<Record<LabelCategory, Map<string, string>>>;

function replacementsOf(batch: LabelRenameBatch): Replacements {
    const replacements: Replacements = {
        activity: new Map(),
        workObject: new Map(),
    };
    for (const change of batch) {
        const category: unknown = change?.category;
        if (!isLabelCategory(category)) {
            throw new TypeError(`Unknown label category: ${String(category)}`);
        }
        const byOriginalLabel = replacements[category];
        const existing = byOriginalLabel.get(change.originalLabel);
        if (existing !== undefined && existing !== change.label) {
            throw new Error(
                `Conflicting replacements for ${category} label ${change.originalLabel}`,
            );
        }
        byOriginalLabel.set(change.originalLabel, change.label);
    }
    return replacements;
}

function isLabelCategory(category: unknown): category is LabelCategory {
    return category === "activity" || category === "workObject";
}

function belongsInLabelDictionary(label: unknown): label is string {
    return typeof label === "string" && label !== "";
}

/**
 * Letters decide before case, and a lowercase label comes before its
 * uppercase form; texts the locale treats as equal keep their order.
 */
function compareLabels(left: string, right: string): number {
    return left.localeCompare(right);
}
