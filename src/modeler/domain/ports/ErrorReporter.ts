/**
 * Where an error goes that must not fail the operation that met it: a host
 * observer or a cleanup that throws after an import committed (ADR ARC-6), or
 * a provider that throws while a color is picked (ADR EDT-2).
 */
export interface ErrorReporter {
    report(error: unknown): void;
}
