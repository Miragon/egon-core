import type { ErrorReporter } from "../domain/ports";
import { reportPostCommitError } from "../../shared/infrastructure/reportError";

/** Reports through the browser's error reporting, with a console fallback. */
export const postCommitErrorReporter: ErrorReporter = Object.freeze({
    report: reportPostCommitError,
});
