import { afterEach, describe, expect, it, vi } from "vitest";
import { HexAlphaColorPicker } from "react-colorful";
import { html, render } from "diagram-js/lib/ui";

import {
    mouseDrag,
    touchDrag,
    type SliderPosition,
} from "../../../../__tests__/helpers/sliderDrag";
import { windowErrors } from "../../../../__tests__/helpers/windowErrors";

/**
 * react-colorful's pointer path on the Preact runtime of diagram-js: its press
 * handlers read React's `event.nativeEvent`, which only the React adapter
 * supplies. Each drag starts inside a slider and ends past its edge, where
 * the slider clamps, so the expected colors follow from the HSV model alone.
 *
 * Browser tier (ADR TST-2, ADR TST-5): a drag position is a fraction of the
 * slider's laid-out box, and jsdom lays nothing out and has no `Touch`.
 */

const DRAGS = { mouse: mouseDrag, touch: touchDrag } as const;

interface SliderDrag {
    readonly slider: "Color" | "Hue" | "Alpha";
    readonly startColor: string;
    readonly from: SliderPosition;
    readonly to: SliderPosition;
    readonly color: string;
}

const SLIDER_DRAGS: Record<string, SliderDrag> = {
    // Past the top-right corner: full saturation and value at hue 0.
    saturation: {
        slider: "Color",
        startColor: "#000000",
        from: { left: 0.5, top: 0.5 },
        to: { left: 1.5, top: -0.5 },
        color: "#ff0000",
    },
    // Halfway along the hue slider: hue 180, the complement of red.
    hue: {
        slider: "Hue",
        startColor: "#ff0000",
        from: { left: 0.1, top: 0.5 },
        to: { left: 0.5, top: 0.5 },
        color: "#00ffff",
    },
    // Past the left edge: fully transparent, written as alpha 00.
    alpha: {
        slider: "Alpha",
        startColor: "#ff0000",
        from: { left: 0.9, top: 0.5 },
        to: { left: -0.5, top: 0.5 },
        color: "#ff000000",
    },
};

const CASES = (["mouse", "touch"] as const).flatMap((input) =>
    Object.entries(SLIDER_DRAGS).map(
        ([name, drag]) => [input, name, drag] as const,
    ),
);

describe("react-colorful on the Preact runtime", () => {
    let mount: HTMLElement | undefined;
    let errors: ReturnType<typeof windowErrors> | undefined;

    afterEach(() => {
        errors?.stop();
        errors = undefined;
        if (mount) render(null, mount);
        mount?.remove();
        mount = undefined;
    });

    function picker(startColor: string): string[] {
        const picked: string[] = [];
        mount = document.createElement("div");
        document.body.appendChild(mount);
        render(
            html`<${HexAlphaColorPicker}
                color=${startColor}
                onChange=${(color: string) => picked.push(color)}
            />`,
            mount,
        );
        return picked;
    }

    function slider(label: SliderDrag["slider"]): HTMLElement {
        return mount!.querySelector<HTMLElement>(
            `[role="slider"][aria-label="${label}"]`,
        )!;
    }

    it.each(CASES)(
        "a %s drag on the %s slider picks the color where it ends",
        async (input, _name, drag) => {
            errors = windowErrors();
            const picked = picker(drag.startColor);

            DRAGS[input](slider(drag.slider), drag.from, drag.to);

            await vi.waitFor(() => expect(picked.at(-1)).toBe(drag.color));
            expect(errors.errors).toEqual([]);
        },
    );
});
