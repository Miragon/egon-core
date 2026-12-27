/**
 * Ordered, uniquely-keyed store. The first write for a key wins: {@link set}
 * and {@link putEntry} never overwrite, so importing an icon set cannot clobber
 * an existing entry. Only {@link replace} overwrites.
 *
 * A Map, because it keeps insertion order and a lookup by key costs O(1), so
 * building an icon set of n icons stays linear (ADR ARC-11).
 */
export class Dictionary<T> {
    private readonly entries = new Map<string, Entry<T>>();

    get length(): number {
        return this.entries.size;
    }

    /** A fresh array: a later write does not change it. */
    all(): Entry<T>[] {
        return Array.from(this.entries.values());
    }

    isEmpty(): boolean {
        return this.entries.size === 0;
    }

    has(key: string): boolean {
        return this.entries.has(key);
    }

    set(key: string, value: T): void {
        if (!this.has(key)) {
            this.entries.set(key, new Entry(value, key));
        }
    }

    /**
     * The one write that overwrites: a present key keeps its place, as
     * `Map.set` keeps it, and an absent one is appended. A new entry, because
     * {@link appendDict} shares entries between dictionaries.
     */
    replace(key: string, value: T): void {
        this.entries.set(key, new Entry(value, key));
    }

    putEntry(entry: Entry<T>): void {
        if (!this.has(entry.key)) {
            this.entries.set(entry.key, entry);
        }
    }

    /** A fresh array: a later write does not change it. */
    keysArray(): string[] {
        return Array.from(this.entries.keys());
    }

    appendDict(dict: Dictionary<T>): void {
        dict.entries.forEach((entry) => this.putEntry(entry));
    }

    clear(): void {
        this.entries.clear();
    }

    delete(key: string): void {
        this.entries.delete(key);
    }

    /**
     * Throws on a missing key so an absent icon surfaces here instead of
     * silently rendering nothing. An empty value is there: a story document
     * may hold an icon with empty artwork. Use {@link find} when absence is
     * expected.
     */
    get(key: string): T {
        const entry = this.entries.get(key);
        if (!entry) {
            throw new Error(`Key ${key} not found in dictionary`);
        }
        return entry.value;
    }

    find(key: string): T | undefined {
        return this.entries.get(key)?.value;
    }

    toRecord(): Record<string, T> {
        const record: Record<string, T> = {};
        this.entries.forEach((entry) => {
            defineRecordEntry(record, entry.key, entry.value);
        });
        return record;
    }

    /**
     * Skips `null`/`undefined` so a file missing an icon creates no empty key.
     */
    static fromRecord<T>(record: Record<string, T>): Dictionary<T> {
        const dictionary = new Dictionary<T>();
        Object.keys(record).forEach((key) => {
            const value = record[key];
            if (value != null) {
                dictionary.set(key, value);
            }
        });
        return dictionary;
    }
}

export class Entry<T> {
    value: T;
    key: string;

    constructor(value: T, key: string) {
        this.value = value;
        this.key = key;
    }
}

/**
 * Defines the key instead of assigning it: an assignment to `__proto__` sets
 * the record's prototype and drops the entry.
 */
export function defineRecordEntry<T>(
    record: Record<string, T>,
    key: string,
    value: T,
): void {
    Object.defineProperty(record, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
    });
}

/** Own keys only: every record inherits `toString`, `constructor`, … . */
export function hasRecordEntry(
    record: Readonly<Record<string, unknown>>,
    key: string,
): boolean {
    return Object.prototype.hasOwnProperty.call(record, key);
}
