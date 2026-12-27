import { attachedHost } from "@miragon/modeler-api/conformance";
import type { Injector, ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import {
    clientPointOf,
    type ClientPoint,
} from "../../../../__tests__/helpers/pointer";
import type { EditorSessionPurpose } from "../../EditorSessionPurpose";
import {
    createCollaborativeModeler,
    type CollaborativeClientWithExtensions,
    type CollaborativeClientOptions,
} from "../createCollaborativeModeler";

/**
 * A collaborative client on a page, mounted through its production factory,
 * and what a spec reads and aims at on its canvas.
 */
export class MountedClient {
    readonly client: CollaborativeClientWithExtensions;
    readonly host: HTMLElement;
    /** Every editor session the client created, the live one or not. */
    readonly sessions: Injector[] = [];
    private liveSession?: Injector;

    constructor(
        options: CollaborativeClientOptions = {},
        create: (
            options: CollaborativeClientOptions,
        ) => CollaborativeClientWithExtensions = createCollaborativeModeler,
    ) {
        this.host = attachedHost(800, 600);
        this.client = create({
            ...options,
            additionalModules: [
                this.sessionRecorder(),
                ...(options.additionalModules ?? []),
            ],
        });
    }

    mount(): this {
        this.client.attachTo(this.host);
        return this;
    }

    unmount(): void {
        this.client.destroy();
        this.host.parentElement?.remove();
    }

    get<Service>(name: string): Service {
        if (!this.liveSession) throw new Error("no live editor session");
        return this.liveSession.get<Service>(name);
    }

    get canvas(): Canvas {
        return this.get<Canvas>("canvas");
    }

    get svg(): SVGSVGElement {
        return this.query<SVGSVGElement>(".djs-container > svg")!;
    }

    query<Found extends Element | globalThis.Element = globalThis.Element>(
        selector: string,
    ): Found | null {
        return this.host.querySelector(selector) as Found | null;
    }

    element(id: string): Element {
        return this.get<ElementRegistry>("elementRegistry").get(id) as Element;
    }

    shape(id: string): Shape {
        return this.element(id) as Shape;
    }

    graphics(id: string): globalThis.Element {
        return this.get<ElementRegistry>("elementRegistry").getGraphics(id);
    }

    hitOf(id: string): globalThis.Element {
        return this.graphics(id).querySelector(".djs-hit")!;
    }

    emptyCanvas(): globalThis.Element {
        return this.get<ElementRegistry>("elementRegistry").getGraphics(
            this.canvas.getRootElement(),
        );
    }

    /** The place on the screen of a point of the domain story. */
    at(x: number, y: number): ClientPoint {
        return clientPointOf(this.canvas, { x, y });
    }

    select(...ids: string[]): void {
        this.get<Selection>("selection").select(
            ids.map((id) => this.element(id)),
        );
    }

    selectedIds(): string[] {
        return this.get<Selection>("selection")
            .get()
            .map(({ id }) => id);
    }

    /** Presses a key on the focused canvas and gives its event back. */
    pressKey(init: KeyboardEventInit): KeyboardEvent {
        this.svg.focus();
        const event = new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            ...init,
        });
        this.svg.dispatchEvent(event);
        return event;
    }

    private sessionRecorder(): ModuleDeclaration {
        const record = (
            injector: Injector,
            eventBus: EventBus,
            purpose: EditorSessionPurpose,
        ): void => {
            this.sessions.push(injector);
            if (purpose.current === "live") this.liveSession = injector;
            eventBus.on("dst.session.live", () => {
                this.liveSession = injector;
            });
        };
        return {
            __init__: [
                Object.assign(record, {
                    $inject: ["injector", "eventBus", "editorSessionPurpose"],
                }),
            ],
        };
    }
}
