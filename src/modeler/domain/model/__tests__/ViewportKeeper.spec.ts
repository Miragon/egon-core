import { describe, expect, it } from "vitest";

import { ViewportKeeper } from "../ViewportKeeper";

const SHOWN = { x: 0, y: 0, width: 800, height: 600 };
const RESIZED = { x: 0, y: 0, width: 1000, height: 500 };
const HOST_VIEW = { x: 50, y: 40, width: 400, height: 300 };
const NAVIGATED = { x: -120, y: 75.5, width: 1600, height: 1200 };

const NOTHING = { kind: "none" };
/** A fit the canvas leaves out when the story is too large for one. */
const FIT = { kind: "fit", otherwise: NOTHING };

function show(viewport: typeof HOST_VIEW) {
    return { kind: "show", viewport };
}

/** A fit that waited for a size, and the view to show without one. */
function fitOr(viewport: typeof HOST_VIEW) {
    return { kind: "fit", otherwise: show(viewport) };
}

function sizedKeeper(): ViewportKeeper {
    const keeper = new ViewportKeeper();
    keeper.canvasResized(SHOWN);
    return keeper;
}

function unsizedKeeper(): ViewportKeeper {
    const keeper = new ViewportKeeper();
    keeper.canvasResized(undefined);
    return keeper;
}

describe("ViewportKeeper on a canvas with a size", () => {
    it("shows a requested viewport at once, and reports what the canvas shows", () => {
        const keeper = sizedKeeper();

        expect(keeper.request(HOST_VIEW)).toEqual(show(HOST_VIEW));
        expect(keeper.current(NAVIGATED)).toEqual(NAVIGATED);
    });

    it("fits at once", () => {
        expect(sizedKeeper().requestFit()).toEqual(FIT);
    });

    it("reports the canvas's view before anything was kept", () => {
        expect(sizedKeeper().current(SHOWN)).toEqual(SHOWN);
    });

    it("hands out a copy of the canvas's view", () => {
        const measured = { ...SHOWN };

        const current = sizedKeeper().current(measured);
        measured.x = 99;

        expect(current).toEqual(SHOWN);
    });

    it("keeps the view the canvas shows after it was resized", () => {
        const keeper = sizedKeeper();
        keeper.request(HOST_VIEW);

        expect(keeper.canvasResized(RESIZED)).toEqual(NOTHING);
        keeper.canvasResized(undefined);

        expect(keeper.current(undefined)).toEqual(RESIZED);
        expect(keeper.canvasResized(SHOWN)).toEqual(show(RESIZED));
    });

    it("keeps the view the canvas showed although nothing was requested or navigated to", () => {
        const keeper = sizedKeeper();

        expect(keeper.canvasResized(undefined)).toEqual(NOTHING);

        expect(keeper.current(undefined)).toEqual(SHOWN);
        expect(keeper.canvasResized(RESIZED)).toEqual(show(SHOWN));
    });

    it("keeps the view the canvas shows after a resize although nothing was requested", () => {
        const keeper = sizedKeeper();
        keeper.canvasResized(RESIZED);
        keeper.canvasResized(undefined);

        expect(keeper.current(undefined)).toEqual(RESIZED);
        expect(keeper.canvasResized(SHOWN)).toEqual(show(RESIZED));
    });
});

describe("ViewportKeeper on a canvas without a size", () => {
    it("has no view to keep before it had a size, one was requested or navigated to", () => {
        const keeper = unsizedKeeper();

        expect(keeper.current(undefined)).toBeUndefined();
        expect(keeper.canvasResized(SHOWN)).toEqual(NOTHING);
        expect(keeper.current(SHOWN)).toEqual(SHOWN);
    });

    it("counts a canvas as without a size before it reported one", () => {
        const keeper = new ViewportKeeper();

        expect(keeper.request(HOST_VIEW)).toEqual(NOTHING);
        expect(keeper.current(SHOWN)).toEqual(HOST_VIEW);
    });

    it("holds a requested viewport and shows it once the canvas has a size", () => {
        const keeper = unsizedKeeper();

        expect(keeper.request(HOST_VIEW)).toEqual(NOTHING);
        expect(keeper.current(undefined)).toEqual(HOST_VIEW);
        expect(keeper.canvasResized(SHOWN)).toEqual(show(HOST_VIEW));
        expect(keeper.canvasResized(RESIZED)).toEqual(NOTHING);
    });

    it("counts a measured box without an area as no size", () => {
        const keeper = unsizedKeeper();
        keeper.request(HOST_VIEW);

        expect(
            keeper.canvasResized({ x: 0, y: 0, width: 0, height: 0 }),
        ).toEqual(NOTHING);
        expect(
            keeper.canvasResized({ x: 0, y: 0, width: NaN, height: NaN }),
        ).toEqual(NOTHING);
        expect(keeper.current({ x: 0, y: 0, width: 0, height: 0 })).toEqual(
            HOST_VIEW,
        );
        expect(keeper.canvasResized(SHOWN)).toEqual(show(HOST_VIEW));
    });

    it("holds a fit until the canvas has a size", () => {
        const keeper = unsizedKeeper();

        expect(keeper.requestFit()).toEqual(NOTHING);
        expect(keeper.canvasResized(undefined)).toEqual(NOTHING);
        expect(keeper.canvasResized(SHOWN)).toEqual(FIT);
        expect(keeper.canvasResized(RESIZED)).toEqual(NOTHING);
    });

    it("shows a viewport requested after a fit instead of the fit", () => {
        const keeper = unsizedKeeper();
        keeper.requestFit();
        keeper.request(HOST_VIEW);

        expect(keeper.canvasResized(SHOWN)).toEqual(show(HOST_VIEW));
    });

    it("fits instead of a viewport requested before the fit", () => {
        const keeper = unsizedKeeper();
        keeper.request(HOST_VIEW);
        keeper.requestFit();

        expect(keeper.current(undefined)).toEqual(HOST_VIEW);
        expect(keeper.canvasResized(SHOWN)).toEqual(fitOr(HOST_VIEW));
    });

    it("keeps the view the canvas has when a fit that waited finds a story too large", () => {
        const keeper = unsizedKeeper();
        keeper.requestFit();
        keeper.canvasResized(SHOWN);

        keeper.canvasResized(undefined);

        expect(keeper.current(undefined)).toEqual(SHOWN);
        expect(keeper.canvasResized(RESIZED)).toEqual(show(SHOWN));
    });

    it("ignores navigation it cannot measure", () => {
        const keeper = unsizedKeeper();
        keeper.request(HOST_VIEW);

        keeper.canvasNavigated(NAVIGATED);
        keeper.canvasNavigated(undefined);

        expect(keeper.current(undefined)).toEqual(HOST_VIEW);
    });
});

describe("ViewportKeeper when the canvas loses its size", () => {
    it("keeps the last view the user navigated to and shows it again once the canvas has a size", () => {
        const keeper = sizedKeeper();
        keeper.canvasNavigated(NAVIGATED);

        expect(keeper.canvasResized(undefined)).toEqual(NOTHING);
        expect(keeper.current(undefined)).toEqual(NAVIGATED);
        expect(keeper.canvasResized(RESIZED)).toEqual(show(NAVIGATED));
    });

    it("keeps the last requested viewport", () => {
        const keeper = sizedKeeper();
        keeper.request(HOST_VIEW);
        keeper.canvasResized(undefined);

        expect(keeper.canvasResized(SHOWN)).toEqual(show(HOST_VIEW));
    });

    it("keeps a fit that is still waiting", () => {
        const keeper = unsizedKeeper();
        keeper.request(HOST_VIEW);
        keeper.canvasResized(SHOWN);
        keeper.canvasResized(undefined);
        keeper.requestFit();
        keeper.canvasResized(undefined);

        expect(keeper.canvasResized(SHOWN)).toEqual(fitOr(HOST_VIEW));
    });

    it("ignores a navigated box without an area", () => {
        const keeper = sizedKeeper();
        keeper.canvasNavigated(NAVIGATED);
        keeper.canvasNavigated({ x: 0, y: 0, width: 0, height: 600 });
        keeper.canvasResized(undefined);

        expect(keeper.current(undefined)).toEqual(NAVIGATED);
    });
});

describe("ViewportKeeper hands a host a view it can show", () => {
    it("hands a host the view at scale 1 from the origin of a 1024 × 768 canvas while the canvas never had a size", () => {
        expect(unsizedKeeper().currentForHost(undefined)).toEqual({
            x: 0,
            y: 0,
            width: 1024,
            height: 768,
        });
    });

    it("hands a host the view kept while the canvas has no size", () => {
        const keeper = unsizedKeeper();
        keeper.request(HOST_VIEW);

        expect(keeper.currentForHost(undefined)).toEqual(HOST_VIEW);
    });

    it("hands a host the canvas's view while it has a size", () => {
        expect(sizedKeeper().currentForHost(NAVIGATED)).toEqual(NAVIGATED);
    });
});

describe("ViewportKeeper rejects a viewport without an area", () => {
    it.each([
        ["a zero width", { x: 0, y: 0, width: 0, height: 300 }],
        ["a zero height", { x: 0, y: 0, width: 400, height: 0 }],
        ["a negative width", { x: 0, y: 0, width: -400, height: 300 }],
        ["a negative height", { x: 0, y: 0, width: 400, height: -300 }],
        ["a non-finite x", { x: NaN, y: 0, width: 400, height: 300 }],
        ["a non-finite y", { x: 0, y: Infinity, width: 400, height: 300 }],
        ["a non-finite width", { x: 0, y: 0, width: Infinity, height: 300 }],
        ["a non-finite height", { x: 0, y: 0, width: 400, height: NaN }],
    ])("with %s, keeping the view it had", (_case, viewport) => {
        const keeper = sizedKeeper();
        keeper.request(HOST_VIEW);

        expect(() => keeper.request(viewport)).toThrow(
            new TypeError(
                "A viewport is { x, y, width, height } with finite numbers and a positive width and height",
            ),
        );
        keeper.canvasResized(undefined);
        expect(keeper.current(undefined)).toEqual(HOST_VIEW);
    });
});
