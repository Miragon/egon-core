import type { Injector, ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";

import {
    EgonClient,
    type EgonEventMap,
    type EgonEventName,
} from "../../modeler/service/EgonClient";
import type { EgonClientConfig } from "../../modeler/service/EgonClientConfig";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../shared/infrastructure/debounce";

/** What a host callback for `E` receives; `story.changed` receives nothing. */
export type EgonEventPayload<E extends EgonEventName> =
    Parameters<EgonEventMap[E]> extends [infer Payload] ? Payload : undefined;

/** The didi services `EgonClient` hides, for specs that need to reach them. */
export interface TestDiagramServices {
    /** Resolves `token` in the editor session the client currently shows. */
    get<T>(token: string): T;
}

/**
 * Host events without sleeps. The harness sets the host-event debounce window
 * to zero, so a debounced callback is one queued zero-delay timer.
 */
export interface TestDiagramEvents {
    /** Subscribes now; resolves with the payload of the next emission. */
    next<E extends EgonEventName>(name: E): Promise<EgonEventPayload<E>>;
    /**
     * Resolves once every host callback armed so far has been delivered. Call
     * it from the same task that armed them: timers of equal delay run in the
     * order they were queued, so this one runs after theirs.
     */
    flush(): Promise<void>;
    /**
     * Runs `action` while subscribed to `name`, flushes, and rejects if `name`
     * fired: "no event" proven without waiting out a window.
     */
    none(name: EgonEventName, action: () => unknown): Promise<void>;
}

export interface TestDiagram {
    client: EgonClient;
    container: HTMLElement;
    services: TestDiagramServices;
    events: TestDiagramEvents;
    cleanup: () => void;
}

/**
 * Browser-tier only: jsdom's `getBBox` returns zeros, so the canvas never lays
 * out. An owned container is sized because diagram-js reads its dimensions on
 * init. A supplied one stays caller-owned, so isolation specs can share a host.
 *
 * Harness modules go first, so a spec's `additionalModules` can still
 * override the debounce window.
 */
export async function createTestDiagram(
    config: Partial<Omit<EgonClientConfig, "container">> = {},
    additionalModules: ModuleDeclaration[] = [],
    existingContainer?: HTMLElement,
): Promise<TestDiagram> {
    const ownsContainer = !existingContainer;
    const container = existingContainer ?? document.createElement("div");
    if (ownsContainer) {
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
    }

    const sessions = trackLiveSessions();
    const client = await EgonClient.create({ container, ...config }, [
        sessions.module,
        { [HOST_EVENT_DEBOUNCE_CONFIG]: ["value", { debounceMs: 0 }] },
        ...additionalModules,
    ]);

    return {
        client,
        container,
        services: {
            get: <T>(token: string): T => sessions.current().get<T>(token),
        },
        events: hostEvents(client),
        cleanup: () => {
            client.destroy();
            if (ownsContainer) container.remove();
        },
    };
}

/**
 * Every editor session (the live one, import rehearsals, visual-export
 * renders) instantiates the probe. Rehearsals and export renders keep their
 * canvas under a `[data-egon-import-candidate]` staging host, and an export
 * render lives there while it rasterizes asynchronously. An import applied
 * in place keeps the live session (ADR ARC-8); only one that takes the swap
 * or the last fallback promotes a candidate into the container. So the live
 * session is the newest undestroyed one whose canvas is outside any staging
 * host: during a promotion that is the promoted candidate, never the
 * previous session.
 */
function trackLiveSessions(): {
    module: ModuleDeclaration;
    current(): Injector;
} {
    const undestroyed: Injector[] = [];

    function captureSession(injector: Injector, eventBus: EventBus): void {
        undestroyed.push(injector);
        eventBus.on("diagram.destroy", () => {
            undestroyed.splice(undestroyed.indexOf(injector), 1);
        });
    }
    captureSession.$inject = ["injector", "eventBus"];

    const isStaged = (injector: Injector): boolean =>
        injector
            .get<Canvas>("canvas")
            .getContainer()
            .closest("[data-egon-import-candidate]") !== null;

    return {
        module: { __init__: [captureSession] },
        current: () => {
            const injector = [...undestroyed]
                .reverse()
                .find((session) => !isStaged(session));
            if (!injector) {
                throw new Error("The client has no live editor session");
            }
            return injector;
        },
    };
}

function hostEvents(client: EgonClient): TestDiagramEvents {
    const flush = (): Promise<void> =>
        new Promise((resolve) => setTimeout(resolve, 0));

    return {
        next: <E extends EgonEventName>(name: E) =>
            new Promise<EgonEventPayload<E>>((resolve) => {
                const once = ((payload: EgonEventPayload<E>) => {
                    client.off(name, once);
                    resolve(payload);
                }) as EgonEventMap[E];
                client.on(name, once);
            }),
        flush,
        none: async (name, action) => {
            const received: unknown[] = [];
            const record = ((payload: unknown) =>
                received.push(payload)) as EgonEventMap[typeof name];
            client.on(name, record);
            try {
                await action();
                await flush();
            } finally {
                client.off(name, record);
            }
            if (received.length > 0) {
                throw new Error(
                    `Expected no ${name}, but it fired ${received.length} time(s)`,
                );
            }
        },
    };
}
