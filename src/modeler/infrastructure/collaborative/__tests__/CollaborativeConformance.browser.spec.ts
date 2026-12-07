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
 * that no longer shows fails the run until it is removed.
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
    // Recommendations (API-4 holds the client to them)
    "L1 (recommended, 1.5): an accepted import cancels a running gesture, its release included, and a rejected one leaves it running":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^startGesture is undefined — that an import cancels a running gesture/,
                },
            ],
            reason: "the harness has no startGesture yet",
        },
    "drop (recommended, 1.6): an import from the change listener of a drop waits until the drop has ended, and its Promise settles after the import":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^startGesture is undefined — that an import from the change listener of a drop/,
                },
            ],
            reason: "the harness has no startGesture yet",
        },
    "drag start (recommended, 1.6): an import from the selection listener at the start of a move or a palette create runs once the drag has started, and then ends it":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^startGesture is undefined — that an import from the selection listener at a drag's start/,
                },
            ],
            reason: "the harness has no startGesture yet",
        },
    "user action (recommended, 1.6): an import from the selection listener of a delete, an undo or a redo waits until the command has finished, and imports keep their call order":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — imports from the selection listener during a delete, an undo and a redo were not checked$/,
                },
            ],
            reason: "no elements surface yet",
        },
    "destroy from a listener (recommended, 1.6): a host may destroy the modeler from its listener at a drag's start, a drop, an Escape, a reveal() or an import, nothing throws, no listener is called afterwards and that import rejects, and a listener unsubscribed during a delivery is not called":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^startGesture is undefined — .*; the modeler exposes no elements surface \(optional\) — a destroy\(\) from elements\.onSelection inside reveal\(\) was not checked$/,
                },
            ],
            reason: "the harness has no startGesture yet; a destroy is not held until the user's input ends",
        },
    "keys (recommended): a key aimed at the host's controls and editors or at <body> is left alone, a keydown or keyup without a key throws nothing, a key on the focused canvas acts":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — that Delete on the focused canvas removes a revealed element was not verified/,
                },
            ],
            reason: "no elements surface yet",
        },
    // Optional surfaces that this conformance level needs
    "interaction (when present, 1.5): active() follows every gesture to its drop and its cancel, never an armed tool, and onChange reports each change once":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no interaction surface \(optional, 1\.5\) — nothing to verify$/,
                },
            ],
            reason: "no interaction surface yet",
        },
    "elements (when present): stable ids across re-imports and unrelated edits, reveal and selection semantics":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — nothing to verify$/,
                },
            ],
            reason: "no elements surface yet",
        },
    "elements (when present): ids and names survive export → import, in this and in a fresh instance":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — nothing to verify$/,
                },
            ],
            reason: "no elements surface yet",
        },
    "elements (when present, recommended): ids created on two peers at the same time do not collide":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — nothing to verify$/,
                },
            ],
            reason: "no elements surface yet; new ids already follow DOC-6",
        },
    "elements.bounds (when present): a finite box in diagram coordinates for every listed id, undefined for an unknown one, live after a new element and a move":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no elements surface \(optional\) — nothing to verify$/,
                },
            ],
            reason: "no elements surface yet",
        },
    "contentBounds (when present): a finite box in diagram coordinates around every listed element, live after a new element, unchanged by zoom and scroll":
        {
            shortfalls: [
                {
                    kind: "skips",
                    detail: /^the modeler exposes no contentBounds \(optional, 1\.3\) — nothing to verify$/,
                },
            ],
            reason: "no contentBounds yet",
        },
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
