/**
 * Records what reaches the window as an `error` or an `unhandledrejection`
 * event, as the conformance kit does, and keeps the browser from logging it,
 * so a spec can assert that nothing escaped to the page.
 */
export function windowErrors(): { errors: string[]; stop(): void } {
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => {
        errors.push(String(event.error ?? event.message));
        event.preventDefault();
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
        errors.push(String(event.reason));
        event.preventDefault();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return {
        errors,
        stop: () => {
            window.removeEventListener("error", onError);
            window.removeEventListener("unhandledrejection", onRejection);
        },
    };
}
