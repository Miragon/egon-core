import type { ModuleDeclaration } from "didi";

import type { HostFreeArea } from "../../domain/model/FreeArea";

/** Where a host's chrome leaves the canvas free, asked each time it matters. */
export interface FreeAreaSource {
    read(): HostFreeArea;
}

/** The free area of a client whose host names none. */
export const NO_HOST_FREE_AREA: FreeAreaSource = Object.freeze({
    read: () => ({}),
});

/** Added to every editor session of a client whose host may name a free area. */
export function hostFreeAreaModule(
    read: FreeAreaSource["read"],
): ModuleDeclaration {
    return { domainStoryFreeArea: ["value", { read }] };
}
