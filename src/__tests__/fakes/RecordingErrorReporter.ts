import type { ErrorReporter } from "../../modeler/domain/ports/ErrorReporter";

/**
 * An `ErrorReporter` for service specs (ADR TST-5). It keeps every reported
 * error in order and never throws, as the browser's error reporting does not.
 */
export class RecordingErrorReporter implements ErrorReporter {
    private readonly errors: unknown[] = [];

    report(error: unknown): void {
        this.errors.push(error);
    }

    get reported(): readonly unknown[] {
        return [...this.errors];
    }
}
