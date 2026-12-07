import type { ClientLifecycle } from "../domain/model/ClientLifecycle";
import type { GesturePort } from "../domain/ports/GesturePort";
import { HostListeners } from "./HostListeners";

type GestureListener = (running: boolean) => void;

/**
 * Shaped like the collaborative-modeler contract's `InteractionSurface`,
 * which names gesture state `interaction`: what the glossary calls an
 * interaction, an open label editor or activity popup, is no gesture.
 */
export interface CollaborativeInteractionSurface {
    active(): boolean;
    onChange(listener: GestureListener): () => void;
}

/**
 * Whether the user holds a gesture on the canvas of a collaborative client,
 * for a host that defers a remote import while one runs (ADR API-4). Each
 * listener hears a gesture's start and its end once, in that order, and
 * reads the new state inside its call. Changes reach the host through the
 * client's one lifecycle, so nothing is delivered once the client is closed,
 * also not the cancel of a held gesture that the destroy itself ends. An
 * import does not mute them: its cancel of a held gesture is the end the host
 * waits for.
 */
export class CollaborativeGestureWatch {
    /**
     * What the client hands a host: a frozen object of the contract's
     * methods and nothing else, so `connect` and `disconnect` stay the
     * client's, and a method detached from it still works.
     */
    readonly surface: CollaborativeInteractionSurface = Object.freeze({
        active: () => this.active(),
        onChange: (listener: GestureListener) =>
            this.onGestureChanged(listener),
    });
    private stopFollowingGestures?: () => void;
    private running = false;
    private readonly listeners: HostListeners<[boolean]>;
    private readonly deliveringListeners = new Map<
        GestureListener,
        GestureListener
    >();

    constructor(
        private readonly lifecycle: ClientLifecycle,
        reportError: (error: unknown) => void,
    ) {
        this.listeners = new HostListeners(lifecycle, reportError);
    }

    /** Called once the client is attached to the canvas. */
    connect(gestures: GesturePort): void {
        this.changeTo(gestures.isGestureRunning());
        this.stopFollowingGestures = gestures.onGestureChanged((running) =>
            this.changeTo(running),
        );
    }

    /** Called when the client is destroyed, before its canvas goes. */
    disconnect(): void {
        this.listeners.clear();
        this.deliveringListeners.clear();
        this.stopFollowingGestures?.();
        this.stopFollowingGestures = undefined;
        this.running = false;
    }

    /** `false` before the client is attached and once it is closed. */
    active(): boolean {
        return !this.lifecycle.closed && this.running;
    }

    onGestureChanged(listener: GestureListener): () => void {
        const delivering =
            this.deliveringListeners.get(listener) ??
            this.onlyRealChanges(listener);
        this.deliveringListeners.set(listener, delivering);
        const unsubscribe = this.listeners.add(delivering);
        return () => {
            // An old unsubscribe, called again, must not drop the wrapper of
            // a later subscription of the same listener.
            if (this.deliveringListeners.get(listener) === delivering) {
                this.deliveringListeners.delete(listener);
                unsubscribe();
            }
        };
    }

    private changeTo(running: boolean): void {
        if (this.running === running) {
            return;
        }
        this.running = running;
        this.listeners.deliver(running);
    }

    /**
     * An earlier listener may have started or ended a gesture again during
     * the delivery, which reached every listener with the newer state
     * already; a listener never hears the state it heard last once more.
     */
    private onlyRealChanges(listener: GestureListener): GestureListener {
        let heard = this.running;
        return (running) => {
            if (running !== this.running || running === heard) {
                return;
            }
            heard = running;
            listener(running);
        };
    }
}
