import { afterAll, afterEach } from "vitest";

import {
    takeCatalogueStopsOutsideSpecs,
    watchCatalogueStops,
} from "../helpers/catalogueStops";

// No module of diagram-js or of the core stops an event the core relies
// on (ADR ARC-10): the installer would ignore and report it, which a spec
// that stubs the report away never sees, so the stop fails the spec here.
watchCatalogueStops();

function failOnCatalogueStops(): void {
    const stops = takeCatalogueStopsOutsideSpecs();
    if (stops.length > 0) {
        throw new Error(
            `A listener that no spec registered stopped an event the core ` +
                `relies on (ADR ARC-10):\n${stops.join("\n")}`,
        );
    }
}

afterEach(failOnCatalogueStops);
// A spec's `afterAll` and `onTestFinished` run after the last `afterEach`,
// and a teardown there fires events of its own.
afterAll(failOnCatalogueStops);
