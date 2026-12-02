/**
 * A deep copy that holds exactly what `JSON.parse(JSON.stringify(value))`
 * returns, without writing and reading the text in between: `toJSON` is
 * honoured, boxed primitives are unwrapped, what JSON cannot hold is dropped
 * from objects and becomes `null` in arrays, and a cycle or a big integer
 * throws a `TypeError`.
 */
export function copyAsJson<T>(value: T): T {
    return copyValue(value, "", new Set()) as T;
}

function copyValue(
    value: unknown,
    key: string,
    ancestors: Set<object>,
): unknown {
    const serialized = unboxed(applyToJson(value, key));
    if (
        serialized === null ||
        typeof serialized === "string" ||
        typeof serialized === "boolean"
    ) {
        return serialized;
    }
    if (typeof serialized === "number") {
        // Adding zero turns -0 into 0, which is what the JSON text holds.
        return Number.isFinite(serialized) ? serialized + 0 : null;
    }
    if (typeof serialized === "bigint") {
        throw new TypeError("A big integer cannot be copied as JSON");
    }
    if (typeof serialized !== "object") {
        return undefined;
    }
    if (ancestors.has(serialized)) {
        throw new TypeError("A cyclic value cannot be copied as JSON");
    }
    ancestors.add(serialized);
    try {
        return Array.isArray(serialized)
            ? copyArray(serialized, ancestors)
            : copyObject(serialized as Record<string, unknown>, ancestors);
    } finally {
        ancestors.delete(serialized);
    }
}

function applyToJson(value: unknown, key: string): unknown {
    const toJson =
        typeof value === "object" && value !== null
            ? (value as { toJSON?: unknown }).toJSON
            : undefined;
    return typeof toJson === "function" ? toJson.call(value, key) : value;
}

function unboxed(value: unknown): unknown {
    if (value instanceof Number) return Number(value);
    if (value instanceof String) return String(value);
    if (value instanceof Boolean) return value.valueOf();
    return value;
}

function copyArray(
    source: readonly unknown[],
    ancestors: Set<object>,
): unknown[] {
    return Array.from(
        { length: source.length },
        (_, index) =>
            copyValue(source[index], String(index), ancestors) ?? null,
    );
}

function copyObject(
    source: Record<string, unknown>,
    ancestors: Set<object>,
): Record<string, unknown> {
    // `fromEntries` defines own properties, so a `__proto__` key stays data.
    return Object.fromEntries(
        Object.keys(source).flatMap((key) => {
            const copied = copyValue(source[key], key, ancestors);
            return copied === undefined ? [] : [[key, copied]];
        }),
    );
}
