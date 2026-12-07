// A host loads the package's styles. Without them an element's hit area
// takes no pointer, and the harness's double click would miss the actor.
import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type Diagram from "diagram-js";
import type Canvas from "diagram-js/lib/core/Canvas";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";
import type { Injector, ModuleDeclaration } from "didi";
import type { CollaborativeModeler } from "@miragon/modeler-api";
import {
    attachedHost,
    conformanceCases,
    registerConformance,
    type ConformanceHarness,
    type GestureKind,
    type HeldGesture,
} from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { DirectEditing } from "diagram-js-direct-editing";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import { DiagramJsIconAdapter } from "../../DiagramJsIconAdapter";
import type { DomainStoryElementFactory } from "../../element-factory/DomainStoryElementFactory";
import type { DomainStoryModeling } from "../../modeling/DomainStoryModeling";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import {
    centreOf,
    clickOn,
    pressEscape,
    pressOn,
    type ClientPoint,
    type HeldPointer,
} from "../../../../__tests__/helpers/pointer";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * The collaborative-modeler contract's conformance kit, the acceptance test
 * of the collaborative client (ADR API-4). Browser tier: every case imports
 * story documents into a real canvas (ADR TST-2). The kit mounts through the
 * production factory into its own `attachedHost()`, so the shared harness
 * helpers, which mount `EgonClient`, do not apply here.
 *
 * A skipped case and an advisory fail like a violated law, unless the case
 * is on `NOT_YET_MET`. An entry lists every shortfall its case shows, each
 * with a pattern for the kit's message, so the case fails the run when it
 * falls short in any other way. The list only shrinks: a listed shortfall
 * that no longer shows fails the run until it is removed. A pattern may only
 * be replaced by one that matches the same kit message, of the same kind,
 * with strictly fewer unverified parts, never by one for a new reason.
 */

type ShortfallKind = "fails" | "skips" | "advises";

interface ExpectedShortfall {
    readonly kind: ShortfallKind;
    /** Matches the kit's message, so a shortfall for another reason fails the run. */
    readonly detail: RegExp;
}

interface NotYetMet {
    /** The decision or law gap behind it. */
    readonly reason: string;
    /** Every shortfall the case shows today; each one must still show. */
    readonly shortfalls: readonly ExpectedShortfall[];
}

const NOT_YET_MET: Readonly<Record<string, NotYetMet>> = {
    // Outside this conformance level for good (API-4)
    "viewer (when shipped): read-only, silent, canonical, fits, reveals, keeps foreign content, unshaken by a rejected import":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^createReadonly is undefined — the package ships no viewer mount$/,
                },
            ],
            reason: "API-4 leaves the read-only viewer out of this conformance level",
        },
    "appearance (when present, 1.5): a theme is view state, and a theme the modeler does not list draws themes[0], whatever mode the page shows":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no appearance surface \(optional, 1\.5\) — nothing to verify$/,
                },
            ],
            reason: "API-4 leaves the appearance surface out of this conformance level",
        },
};

/** Kit cases import many documents and wait up to 2 s for some calls. */
const CASE_TIMEOUT_MS = 30_000;

const ROBOT_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="#9467bd"/></svg>';

/**
 * Follows the injector of every editor session of one client. Outside an
 * import, the newest live session is the active one: an import destroys its
 * rehearsal, and the session it replaced when it took the swap or the last
 * fallback (ADR ARC-8).
 */
class EditorSessionProbe {
    private readonly liveInjectors: Injector[] = [];
    private readonly editedElementIds = new Map<Injector, string>();

    readonly module: ModuleDeclaration = {
        __init__: ["conformanceEditorSessionProbe"],
        conformanceEditorSessionProbe: [
            "factory",
            [
                "injector",
                "eventBus",
                (injector: Injector, eventBus: EventBus) => {
                    this.liveInjectors.push(injector);
                    eventBus.on(
                        "directEditing.activate",
                        (event: { active: { element: { id: string } } }) => {
                            this.editedElementIds.set(
                                injector,
                                event.active.element.id,
                            );
                        },
                    );
                    eventBus.on("directEditing.deactivate", () => {
                        this.editedElementIds.delete(injector);
                    });
                    eventBus.on("diagram.destroy", () => {
                        this.editedElementIds.delete(injector);
                        this.liveInjectors.splice(
                            this.liveInjectors.indexOf(injector),
                            1,
                        );
                    });
                    return {};
                },
            ],
        ],
    };

    get<T>(service: string): T {
        return this.activeInjector().get<T>(service);
    }

    editedElementId(): string | undefined {
        return this.editedElementIds.get(this.activeInjector());
    }

    private activeInjector(): Injector {
        const injector = this.liveInjectors[this.liveInjectors.length - 1];
        if (!injector) throw new Error("The client has no editor session");
        return injector;
    }
}

const probes = new WeakMap<CollaborativeModeler, EditorSessionProbe>();
const mountedModelers: CollaborativeModeler[] = [];
const mountedHosts: HTMLElement[] = [];
// Shared across clients, so every new element differs from the previous one.
let mutationCount = 0;

function probeOf(modeler: CollaborativeModeler): EditorSessionProbe {
    const probe = probes.get(modeler);
    if (!probe) throw new Error("The modeler was not created by the harness");
    return probe;
}

function addActor(modeler: CollaborativeModeler): void {
    const probe = probeOf(modeler);
    mutationCount += 1;
    const shape = probe
        .get<DomainStoryElementFactory>("elementFactory")
        .create("shape", {
            type: "domainStory:actorPerson",
            name: `Actor ${mutationCount}`,
        } as Partial<Shape>);
    probe
        .get<DomainStoryModeling>("modeling")
        .createShape(
            shape,
            { x: 150 + 40 * (mutationCount % 10), y: 650 },
            probe.get<Canvas>("canvas").getRootElement() as unknown as Shape,
        );
}

/** The path `EgonClient.addIcon` takes, on the client's active session. */
function addIconToIconSet(modeler: CollaborativeModeler): void {
    const probe = probeOf(modeler);
    const iconAdapter = new DiagramJsIconAdapter({
        get: <T>(service: string) => probe.get<T>(service),
    } as unknown as Diagram);
    try {
        iconAdapter.addIcon("actor", "Robot", ROBOT_ICON);
    } finally {
        iconAdapter.destroy();
    }
}

/** Typed the same on every call; the export writes a label verbatim. */
const TYPED_LABEL = "Moviegoer at noon";
const EDITED_ELEMENT_ID = "shape_1001";

function labelEditorContent(modeler: CollaborativeModeler): HTMLElement | null {
    const probe = probeOf(modeler);
    if (probe.editedElementId() === undefined) return null;
    return probe
        .get<DirectEditing>("directEditing")
        .$textbox.querySelector<HTMLElement>(".djs-direct-editing-content");
}

/** The way a user does: a double click on the actor, then typing. */
async function openLabelEditor(modeler: CollaborativeModeler): Promise<void> {
    const canvasContainer = probeOf(modeler)
        .get<Canvas>("canvas")
        .getContainer();
    const hit = canvasContainer.querySelector(
        `[data-element-id="${EDITED_ELEMENT_ID}"] .djs-hit`,
    );
    if (!hit) throw new Error(`${EDITED_ELEMENT_ID} is not drawn`);
    await userEvent.dblClick(hit, { force: true } as never);
    await expect.poll(() => labelEditorContent(modeler)).not.toBeNull();
    await expect
        .poll(() => document.activeElement)
        .toBe(labelEditorContent(modeler));
    await userEvent.fill(labelEditorContent(modeler)!, TYPED_LABEL);
}

/** Enter, once the editor has the focus a user's next key goes to. */
async function confirmLabelEditor(
    modeler: CollaborativeModeler,
): Promise<void> {
    await expect
        .poll(() => document.activeElement)
        .toBe(labelEditorContent(modeler));
    await userEvent.keyboard("{Enter}");
}

/** Further than MoveCanvas's threshold of 15 px, so the first move pans. */
const PAN_STEP_PX = 40;

/** Pans the kit has not released; its runs share one client. */
const heldPans = new Set<HeldPointer>();

function releaseHeldPans(): void {
    heldPans.forEach((pointer) => pointer.release());
    heldPans.clear();
}

/** Read anew each time, since an import draws a new root. */
function rootGraphicsOf(probe: EditorSessionProbe): Element {
    return probe
        .get<ElementRegistry>("elementRegistry")
        .getGraphics(
            probe.get<Canvas>("canvas").getRootElement(),
        ) as unknown as Element;
}

/**
 * A press on the empty canvas, the way a user pans. The events go to the
 * root's graphics rather than to a page point: the kit stacks its hosts at
 * the same place, so a point could land on another client.
 */
function startPan(modeler: CollaborativeModeler): {
    move(): void;
    drop(): void;
} {
    const probe = probeOf(modeler);
    let at: ClientPoint = centreOf(probe.get<Canvas>("canvas").getContainer());
    const pointer = pressOn(rootGraphicsOf(probe), at);
    heldPans.add(pointer);
    const moveOneStep = (): void => {
        at = {
            clientX: at.clientX + PAN_STEP_PX,
            clientY: at.clientY + PAN_STEP_PX,
        };
        pointer.moveTo(at);
    };
    moveOneStep();
    return {
        move: moveOneStep,
        drop() {
            heldPans.delete(pointer);
            pointer.release();
            // A browser follows the release with a click on the empty canvas,
            // which a pan carries along under the pointer. That click spends
            // the trap MoveCanvas set against it; without it the client's
            // next element click would be swallowed.
            rootGraphicsOf(probe).dispatchEvent(
                new MouseEvent("click", {
                    ...at,
                    button: 0,
                    bubbles: true,
                    cancelable: true,
                    view: window,
                }),
            );
        },
    };
}

/** Further than Dragging's threshold of 5 px, so the first move starts the drag. */
const GESTURE_STEP_PX = 40;
const MOVED_ELEMENT_ID = "shape_1001";
const CREATE_ENTRY = '.djs-palette [data-action^="domainStory-actor"]';
const LASSO_ENTRY = '.djs-palette [data-action="lasso-tool"]';

/**
 * Presses the kit has not released, and whether a gesture or an armed tool
 * may still wait for the pointer; the kit's runs share one page.
 */
const pressedPointers = new Set<HeldPointer>();
let pointerInputHeld = false;

/**
 * Escape first: a release would drop a gesture that still runs, onto a story
 * the kit has moved on from, and an armed tool would take the next press of
 * another client, since Dragging listens on the whole document.
 */
function letGoOfHeldInput(): void {
    if (pointerInputHeld) {
        pressEscape();
        pointerInputHeld = false;
    }
    pressedPointers.forEach((pointer) => pointer.release());
    pressedPointers.clear();
}

function shiftedBy(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

/** Clear of the palette, which sits at the top left. */
function freeCanvasPoint(canvasContainer: Element): ClientPoint {
    const container = canvasContainer.getBoundingClientRect();
    return {
        clientX: container.right - 2 * GESTURE_STEP_PX,
        clientY: container.bottom - 2 * GESTURE_STEP_PX,
    };
}

function requiredElement(within: Element, selector: string): Element {
    const element = within.querySelector(selector);
    if (!element) throw new Error(`${selector} is not drawn`);
    return element;
}

/**
 * A gesture the way a user holds one, driven through diagram-js's own
 * pointer handling. The events go to the client's own graphics, since the
 * kit stacks its hosts at the same place. That alone does not fix where a
 * drop lands: diagram-js's HoverFix resolves a drag's hover by page point,
 * and Chrome sends its own `mouseover` and `mouseout` when the story under
 * the real pointer, which an earlier case left on the stacked hosts, is
 * redrawn. So each drop names its target right before the release, in the
 * same task, where no event of the browser can come between them.
 *
 * Everything the start needs is read before its first event, since a host
 * may destroy the client from a listener of any of them, and the probe has
 * no session then. The kit calls `drop()` and `cancel()` only on a client it
 * has not destroyed, so a drop reads the root again before its first event:
 * an import in place draws a new one.
 */
function startGesture(
    modeler: CollaborativeModeler,
    kind: GestureKind,
): HeldGesture {
    letGoOfHeldInput();
    const probe = probeOf(modeler);
    const canvasContainer = probe.get<Canvas>("canvas").getContainer();
    const freeCanvas = freeCanvasPoint(canvasContainer);
    if (kind === "move") {
        const hit = requiredElement(
            canvasContainer,
            `[data-element-id="${MOVED_ELEMENT_ID}"] .djs-hit`,
        );
        const at = centreOf(hit);
        const pointer = pressOn(hit, at);
        pressedPointers.add(pointer);
        pointerInputHeld = true;
        const movedTo = shiftedBy(at, GESTURE_STEP_PX);
        pointer.moveTo(movedTo);
        return heldPress(pointer, () =>
            pointer.moveTo(movedTo, rootGraphicsOf(probe)),
        );
    }
    const entry = requiredElement(canvasContainer, CREATE_ENTRY);
    const overThePalette = centreOf(
        requiredElement(canvasContainer, ".djs-palette"),
    );
    const pointer = clickOn(entry);
    pointerInputHeld = true;
    if (kind === "create") {
        pointer.moveTo(freeCanvas, rootGraphicsOf(probe));
    } else {
        pointer.moveTo(overThePalette);
    }
    return {
        drop() {
            pointerInputHeld = false;
            pointer.moveTo(freeCanvas, rootGraphicsOf(probe));
            pointer.release();
        },
        cancel() {
            pointerInputHeld = false;
            pressEscape();
        },
    };
}

function heldPress(
    pointer: HeldPointer,
    hoverTheDropTarget: () => void,
): HeldGesture {
    const letGo = (): void => {
        pointerInputHeld = false;
        pressedPointers.delete(pointer);
    };
    return {
        drop() {
            letGo();
            hoverTheDropTarget();
            pointer.release();
        },
        cancel() {
            letGo();
            pressEscape();
            pointer.release();
        },
    };
}

/**
 * A click on the palette's lasso, then the pointer moves onto free canvas
 * without a press, the way a user heads for where the lasso starts. The armed
 * lasso follows that move as a drag of its own, which must not count as a
 * gesture either.
 */
function armTool(modeler: CollaborativeModeler): void {
    letGoOfHeldInput();
    const probe = probeOf(modeler);
    const canvasContainer = probe.get<Canvas>("canvas").getContainer();
    const emptyCanvas = rootGraphicsOf(probe);
    const freeCanvas = freeCanvasPoint(canvasContainer);
    const pointer = clickOn(requiredElement(canvasContainer, LASSO_ENTRY));
    pointerInputHeld = true;
    pointer.moveTo(shiftedBy(freeCanvas, -GESTURE_STEP_PX), emptyCanvas);
    pointer.moveTo(freeCanvas, emptyCanvas);
}

function withForeignFields(text: string): string {
    const document = JSON.parse(text);
    document["x-vendor-envelope"] = "kept";
    document.iconSet["x-vendor-icons"] = "kept";
    document.domainStory["x-vendor-story"] = "kept";
    document.domainStory.scope["x-vendor-scope"] = "kept";
    document.domainStory.businessObjects.find(
        (element: { id: string }) => element.id === "shape_1001",
    )["x-vendor-element"] = "kept";
    document.domainStory.businessObjects.find(
        (element: { id: string }) => element.id === "connection_2001",
    ).waypoints[0]["x-vendor-waypoint"] = "kept";
    return JSON.stringify(document);
}

function withDanglingActivity(text: string): string {
    const document = JSON.parse(text);
    document.domainStory.businessObjects.push({
        id: "connection_9999",
        type: "domainStory:activity",
        name: "points nowhere",
        number: 3,
        source: "shape_1001",
        target: "shape_0000",
        waypoints: [
            { x: 0, y: 0 },
            { x: 10, y: 10 },
        ],
    });
    return JSON.stringify(document);
}

function minified(text: string): string {
    return JSON.stringify(JSON.parse(text));
}

const harness: ConformanceHarness = {
    async create() {
        const probe = new EditorSessionProbe();
        const modeler = createCollaborativeModeler({
            additionalModules: [probe.module],
        });
        probes.set(modeler, probe);
        mountedModelers.push(modeler);
        const host = attachedHost();
        mountedHosts.push(host);
        modeler.attachTo(host);
        return modeler;
    },
    canonicalTexts: [buyingACinemaTicket, filingAnInvoice],
    looseTexts: [
        minified(filingAnInvoice),
        JSON.stringify(importFixture("egn_export_version_4_0_0.json")),
        JSON.stringify(importFixture("dst_export_version_1_5_0.json")),
        JSON.stringify(importFixture("dst_export_version_2_2_0.json")),
    ],
    invalidTexts: [
        "",
        "{",
        "null",
        "42",
        '"a domain story"',
        '<?xml version="1.0"?><definitions/>',
        '{"iconSet":{"name":"","actors":{},"workObjects":{}}}',
        '{"domainStory":{"businessObjects":[{"id":"shape_1"}],"title":"","description":"","version":"4.0.0"}}',
        '{"domainStory":{"businessObjects":[{"id":"shape_1","type":"domainStory:actorPerson","x":0,"y":0},{"id":"shape_1","type":"domainStory:actorPerson","x":9,"y":9}],"title":"","description":"","version":"4.0.0"}}',
    ],
    probeTexts: [
        buyingACinemaTicket.slice(
            0,
            buyingACinemaTicket.indexOf('"waypoints"'),
        ),
        withDanglingActivity(buyingACinemaTicket),
    ],
    foreignTexts: [
        {
            text: withForeignFields(buyingACinemaTicket),
            mustSurvive: [
                '"x-vendor-envelope": "kept"',
                '"x-vendor-icons": "kept"',
                '"x-vendor-story": "kept"',
                '"x-vendor-scope": "kept"',
                '"x-vendor-element": "kept"',
                '"x-vendor-waypoint": "kept"',
            ],
        },
    ],
    viewState: { x: 120, y: 80, width: 640, height: 480 },
    mutate: (modeler) => addActor(modeler),
    configMutations: [
        {
            name: "add an actor icon to the icon set",
            run: (modeler) => addIconToIconSet(modeler),
        },
    ],
    undo: (modeler) =>
        probeOf(modeler).get<CommandStack>("commandStack").undo(),
    redo: (modeler) =>
        probeOf(modeler).get<CommandStack>("commandStack").redo(),
    openInteraction: (modeler) => openLabelEditor(modeler),
    interactionState(modeler) {
        const elementId = probeOf(modeler).editedElementId();
        if (elementId === undefined) return undefined;
        return {
            elementId,
            text: probeOf(modeler)
                .get<DirectEditing>("directEditing")
                .getValue(),
        };
    },
    commitInteraction: (modeler) => confirmLabelEditor(modeler),
    moveElement(modeler) {
        const probe = probeOf(modeler);
        const moviegoer = probe
            .get<ElementRegistry>("elementRegistry")
            .get("shape_1001") as Shape;
        probe
            .get<DomainStoryModeling>("modeling")
            .moveElements([moviegoer], { x: 120, y: 80 });
        return "shape_1001";
    },
    startPan,
    startGesture,
    armTool,
};

interface ObservedShortfall {
    readonly kind: ShortfallKind;
    readonly detail: string;
}

/** Skips and advisories the kit reported, per case name; cases run one at a time. */
const reportedShortfalls = new Map<string, ObservedShortfall[]>();

function report(caseName: string, shortfall: ObservedShortfall): void {
    const reported = reportedShortfalls.get(caseName) ?? [];
    reported.push(shortfall);
    reportedShortfalls.set(caseName, reported);
}

async function observeShortfalls(
    caseName: string,
    runCase: () => Promise<void>,
): Promise<ObservedShortfall[]> {
    reportedShortfalls.delete(caseName);
    let failure: ObservedShortfall | undefined;
    try {
        await runCase();
    } catch (error) {
        failure = {
            kind: "fails",
            detail: error instanceof Error ? error.message : String(error),
        };
    }
    const reported = reportedShortfalls.get(caseName) ?? [];
    reportedShortfalls.delete(caseName);
    return failure ? [...reported, failure] : reported;
}

function describeShortfalls(shortfalls: readonly ObservedShortfall[]): string {
    return shortfalls
        .map(({ kind, detail }) => `- ${kind}: ${detail}`)
        .join("\n");
}

function isExpected(
    observed: ObservedShortfall,
    expected: ExpectedShortfall,
): boolean {
    return (
        observed.kind === expected.kind && expected.detail.test(observed.detail)
    );
}

describe("collaborative-modeler conformance", () => {
    afterEach(() => {
        releaseHeldPans();
        letGoOfHeldInput();
        mountedModelers.splice(0).forEach((modeler) => modeler.destroy());
        mountedHosts.splice(0).forEach((host) => host.parentElement?.remove());
    });

    registerConformance(
        harness,
        (testName, runCase) => {
            const caseName = testName.replace(/^conformance: /, "");
            const notYetMet = NOT_YET_MET[caseName];
            if (!notYetMet) {
                return it(
                    testName,
                    async () => {
                        const observed = await observeShortfalls(
                            caseName,
                            runCase,
                        );
                        expect(
                            observed,
                            `the case falls short:\n${describeShortfalls(observed)}`,
                        ).toEqual([]);
                    },
                    CASE_TIMEOUT_MS,
                );
            }
            return it(
                `${testName} (not yet met: ${notYetMet.reason})`,
                async () => {
                    const observed = await observeShortfalls(caseName, runCase);
                    expect(
                        observed.length,
                        "the case passes now: remove it from NOT_YET_MET",
                    ).toBeGreaterThan(0);
                    const unexpected = observed.filter(
                        (shortfall) =>
                            !notYetMet.shortfalls.some((expected) =>
                                isExpected(shortfall, expected),
                            ),
                    );
                    expect(
                        unexpected,
                        `the case falls short in a way its NOT_YET_MET entry does not list:\n${describeShortfalls(unexpected)}`,
                    ).toEqual([]);
                    const nowMet = notYetMet.shortfalls.filter(
                        (expected) =>
                            !observed.some((shortfall) =>
                                isExpected(shortfall, expected),
                            ),
                    );
                    expect(
                        nowMet.map(({ kind, detail }) => `${kind}: ${detail}`),
                        "these shortfalls are gone: remove them from the NOT_YET_MET entry",
                    ).toEqual([]);
                },
                CASE_TIMEOUT_MS,
            );
        },
        {
            onSkip: (caseName, reason) =>
                report(caseName, { kind: "skips", detail: reason }),
            onAdvisory: (caseName, advice) =>
                report(caseName, { kind: "advises", detail: advice }),
        },
    );

    it("lists only cases the kit has as not yet met", () => {
        const kitCaseNames = conformanceCases().map(({ name }) => name);

        expect(
            Object.keys(NOT_YET_MET).filter(
                (caseName) => !kitCaseNames.includes(caseName),
            ),
        ).toEqual([]);
    });
});
