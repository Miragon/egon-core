import type { ClientLifecycle } from "../domain/model/ClientLifecycle";
import {
    FreeAreaInsets,
    readFreeAreaCenter,
    type HostFreeArea,
} from "../domain/model/FreeArea";

/** What a host may name of the area its chrome leaves free. */
export interface FreeAreaQuestions {
    /**
     * What the host's chrome covers along the container's edges, read each
     * time a fit of the view after an import runs, which in a container
     * without a size is once it has one, and each time an element is placed
     * without a pointer; absent, the whole container counts as free.
     */
    readonly freeAreaInsets?: () => unknown;
    /**
     * The centre of the area the host's chrome leaves free, in diagram
     * coordinates, read each time an element is placed without a pointer. A
     * fit does not use it, because it names no rectangle.
     */
    readonly freeAreaCenter?: () => unknown;
}

/**
 * Asks the host for its free area each time it matters, and never throws: the
 * import has committed before any fit runs, so a host whose insets throw gets
 * the fit without them instead of a rejection that would claim nothing was
 * imported (contract law L7), and a user who places an element gets it in the
 * canvas's centre. A fit that waited for a size and a placement run outside
 * every method of the client, so asking the host counts as a delivery: a
 * destroy or an import the host requests there leaves the canvas and its
 * story to what goes on (ADR API-4).
 */
export class HostFreeAreaReader {
    constructor(
        private readonly questions: FreeAreaQuestions,
        private readonly lifecycle: ClientLifecycle,
        private readonly reportError: (error: unknown) => void,
    ) {}

    get namesInsets(): boolean {
        return this.questions.freeAreaInsets !== undefined;
    }

    read(): HostFreeArea {
        return {
            center: this.ask(this.questions.freeAreaCenter, readFreeAreaCenter),
            insets: this.readInsets(),
        };
    }

    readInsets(): FreeAreaInsets | undefined {
        return this.ask(this.questions.freeAreaInsets, (insets) =>
            FreeAreaInsets.read(insets),
        );
    }

    private ask<Answer>(
        ask: (() => unknown) | undefined,
        read: (answer: unknown) => Answer | undefined,
    ): Answer | undefined {
        if (!ask || !this.lifecycle.startDelivery()) {
            return undefined;
        }
        try {
            return read(ask());
        } catch (error) {
            this.reportError(error);
            return undefined;
        } finally {
            this.lifecycle.endDelivery();
        }
    }
}
