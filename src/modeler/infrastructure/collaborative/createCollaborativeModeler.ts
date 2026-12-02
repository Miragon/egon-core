import type { ModuleDeclaration } from "didi";
import {
    MODELER_API_VERSION,
    type CollaborativeModeler,
    type CollaborativeModelerOptions,
} from "@miragon/modeler-api";

import { CollaborativeClient } from "../../service/CollaborativeClient";
import { reportPostCommitError } from "../../../shared/infrastructure/reportError";
import { DiagramJsCollaborativeEngine } from "./DiagramJsCollaborativeEngine";

/** The notation id of Domain Storytelling under the contract. */
export const DOMAIN_STORY_NOTATION = "domain-story";

/**
 * The contract's options this client honours so far, under the contract's
 * names, plus `EgonClient`'s escape hatch for diagram-js modules.
 * TypeScript rejects `undoRedoKeys` and `freeArea` only in an object
 * literal: a shared `CollaborativeModelerOptions` object still compiles, and
 * the client ignores both until they are built.
 */
export interface CollaborativeClientOptions extends Pick<
    CollaborativeModelerOptions,
    "fitOnImport"
> {
    /** Extra diagram-js modules for every editor session, as `EgonClient.create` takes them. */
    readonly additionalModules?: ModuleDeclaration[];
}

/**
 * Creates a client that implements the collaborative-modeler contract of
 * `@miragon/modeler-api` on `EgonClient`'s engine (ADR API-4). Inert until
 * the laws pass: no package entry exports it yet.
 */
export function createCollaborativeModeler(
    options: CollaborativeClientOptions = {},
): CollaborativeModeler {
    return new CollaborativeClient({
        meta: {
            notation: DOMAIN_STORY_NOTATION,
            apiVersion: MODELER_API_VERSION,
            editable: true,
        },
        fitOnImport: options.fitOnImport ?? true,
        mountEngine: (host) => {
            if (!isHtmlElement(host)) {
                throw new TypeError(
                    "The collaborative client mounts into an HTML element",
                );
            }
            return new DiagramJsCollaborativeEngine(
                host,
                options.additionalModules,
            );
        },
        reportError: reportPostCommitError,
    });
}

const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

/** By namespace, since every window has its own `HTMLElement` constructor. */
function isHtmlElement(host: Element): host is HTMLElement {
    return host.namespaceURI === XHTML_NAMESPACE;
}
