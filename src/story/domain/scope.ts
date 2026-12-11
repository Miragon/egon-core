/**
 * The story's framing: granularity, current vs. target state, and digital
 * detail, persisted since EGN v4.0.0. The enum values are the exact on-disk
 * tokens. An imported story document may hold a value they do not name, such
 * as one a newer egon.io writes; the import keeps it as it stands and the
 * export writes it back (ADR DOC-4). Each field therefore admits any string,
 * and `string & {}` keeps the enum values as editor completions, which a bare
 * `string` would swallow.
 */
export interface Scope {
    granularity?: Granularity_Grain | Granularity_Goal | (string & {});
    pointInTime?: PointInTime | (string & {});
    domainPurity?: DomainPurity | (string & {});
}

export enum PointInTime {
    AS_IS = "as-is",
    TO_BE = "to-be",
}

export enum DomainPurity {
    PURE = "pure",
    DIGITALIZED = "digitalized",
}

export enum Granularity_Grain {
    COARSE = "coarse-grained",
    MEDIUM = "medium-grained",
    FINE = "fine-grained",
}

export enum Granularity_Goal {
    CLOUD = "cloud-level",
    KITE = "kite-level",
    SEA = "sea-level",
    FISH = "fish-level",
    CLAM = "clam-level",
}
