import { describe, expect, it } from "vitest";

import { registeredInASpec } from "../catalogueStops";

/**
 * Unit tier: the guard tells a spec's own listener from one of diagram-js
 * or of the core by the frame that registered it, which is plain text.
 * That the guard hears a stop on a real event bus,
 * `catalogueStops.browser.spec.ts` pins.
 */

const ORIGIN = "http://localhost:63315";
const DEPS = `${ORIGIN}/node_modules/.vite/vitest/0a1b/deps`;

/** A registration stack as Chromium writes it, the guard's frame first. */
function stack(...frames: string[]): string {
    return [
        "Error",
        `    at EventBus._addListener (${ORIGIN}/src/__tests__/helpers/catalogueStops.ts:40:30)`,
        `    at ${DEPS}/diagram-js_lib_core_EventBus.js?v=8e8912c5:174:8`,
        "    at Array.forEach (<anonymous>)",
        `    at EventBus.on (${DEPS}/diagram-js_lib_core_EventBus.js?v=8e8912c5:173:9)`,
        ...frames,
        `    at Array.instantiate (${DEPS}/diagram-js.js?v=8e8912c5:170:10)`,
    ].join("\n");
}

describe("which listener a spec registered itself", () => {
    it.each([
        [
            "a spec's extension module",
            stack(
                `    at stopDestroy (${ORIGIN}/src/modeler/infrastructure/__tests__/ClientTeardown.browser.spec.ts?import&browserv=1:60:17)`,
            ),
        ],
        [
            "a spec's module through once",
            stack(
                `    at EventBus.once (${DEPS}/diagram-js_lib_core_EventBus.js?v=8e8912c5:260:9)`,
                `    at stopper (${ORIGIN}/src/modeler/infrastructure/__tests__/CompletingEvents.browser.spec.ts:88:5)`,
            ),
        ],
        [
            "a spec's listener through listen()",
            stack(
                `    at listen (${ORIGIN}/src/shared/infrastructure/eventBusListeners.ts:11:12)`,
                `    at hear (${ORIGIN}/src/__tests__/helpers/createTestDiagram.ts:120:3)`,
            ),
        ],
        [
            "a spec's command interceptor",
            stack(
                `    at CommandInterceptor.on (${DEPS}/command-Bolmuet4.js?v=8e8912c5:300:18)`,
                `    at StoppingInterceptor.CommandInterceptor.<computed> [as postExecute] (${DEPS}/command-Bolmuet4.js?v=8e8912c5:330:10)`,
                `    at new StoppingInterceptor (${ORIGIN}/src/modeler/infrastructure/__tests__/CompletingEvents.browser.spec.ts:140:14)`,
            ),
        ],
        [
            "a spec's command interceptor, as diagram-js serves it on its own",
            stack(
                `    at ${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:88:12`,
                `    at forEach (${DEPS}/min-dash.js?v=8e8912c5:181:12)`,
                `    at CommandInterceptor.on (${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:80:2)`,
                `    at ReturnsAValue.hookFn [as postExecuted] (${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:199:8)`,
                `    at new ReturnsAValue (${ORIGIN}/tmp/egon/src/modeler/infrastructure/command-stack/__tests__/runningCommand.browser.spec.ts?import&browserv=1:173:10)`,
            ),
        ],
    ])("%s is the spec's", (_, registration) => {
        expect(registeredInASpec(registration)).toBe(true);
    });

    it.each([
        [
            "a diagram-js module",
            stack(
                `    at new Selection (${DEPS}/selection-DS3DUFHP.js?v=8e8912c5:28:11)`,
            ),
        ],
        [
            "a diagram-js command interceptor",
            stack(
                `    at CommandInterceptor.on (${DEPS}/command-Bolmuet4.js?v=8e8912c5:300:18)`,
                `    at AttachSupport.CommandInterceptor.<computed> [as postExecute] (${DEPS}/command-Bolmuet4.js?v=8e8912c5:330:10)`,
                `    at new AttachSupport (${DEPS}/attach-support-X1.js?v=8e8912c5:50:10)`,
            ),
        ],
        [
            "a diagram-js command interceptor, as diagram-js serves it on its own",
            stack(
                `    at ${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:88:12`,
                `    at forEach (${DEPS}/min-dash.js?v=8e8912c5:181:12)`,
                `    at CommandInterceptor.on (${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:80:2)`,
                `    at AttachSupport.hookFn [as postExecute] (${DEPS}/diagram-js_lib_command_CommandInterceptor.js?v=8e8912c5:199:8)`,
                `    at new AttachSupport (${DEPS}/diagram-js_lib_features_attach-support.js?v=8e8912c5:50:10)`,
            ),
        ],
        [
            "a module of the core through listen()",
            stack(
                `    at listen (${ORIGIN}/src/shared/infrastructure/eventBusListeners.ts:11:12)`,
                `    at new ColorPickerCoordinator (${ORIGIN}/src/modeler/infrastructure/color-picker/ColorPickerCoordinator.ts:26:3)`,
            ),
        ],
        [
            "a module served from a blob",
            stack(
                `    at stopper (blob:${ORIGIN}/6f1c2d3e-1111-2222-3333-444455556666:1:40)`,
            ),
        ],
        ["no frame outside the bus", stack()],
    ])("%s is not the spec's", (_, registration) => {
        expect(registeredInASpec(registration)).toBe(false);
    });
});
