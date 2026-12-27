import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import KeyboardMoveSelectionModule from "diagram-js/lib/features/keyboard-move-selection";
import MinimapModule from "diagram-js-minimap";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type Connect from "diagram-js/lib/features/connect/Connect";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import RuleProvider from "diagram-js/lib/features/rules/RuleProvider";
import type Rules from "diagram-js/lib/features/rules/Rules";
import type ToolManager from "diagram-js/lib/features/tool-manager/ToolManager";
import type { Connection } from "diagram-js/lib/model/Types";

import {
    centreOf,
    clickOn,
    clickWithoutPointer,
    pressEscape,
    pressOn,
    primaryModifier,
    type ClientPoint,
} from "../../../../__tests__/helpers/pointer";
import type { ViewportData } from "../../../domain/model/Viewport";
import type { ColorPickerCoordinator } from "../../color-picker/ColorPickerCoordinator";
import type { DomainStoryModeling } from "../../modeling/DomainStoryModeling";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";
import { MountedClient } from "./mountedClient";

/**
 * Every path on which the user can reach a command, tried on a read-only
 * domain story, and what the user can still do with one (ADR EDT-11).
 * Browser tier (ADR TST-2): the paths start at DOM events on a real canvas.
 * Each refused path is walked once more after the unlock, so none passes
 * because the spec aims beside it.
 */

const CLERK = "shape_3001";
const INVOICE = "shape_3002";
const FILES = "connection_4001";
const TEAM = "group_1";

/** The story of the fixture with a group, the only element that resizes. */
const STORY = withGroup(filingAnInvoice);

function withGroup(text: string): string {
    const story = JSON.parse(text);
    story.domainStory.businessObjects.push({
        id: TEAM,
        type: "domainStory:group",
        name: "Team",
        x: 150,
        y: 350,
        width: 300,
        height: 150,
    });
    return JSON.stringify(story);
}

let on: MountedClient;

async function open(...additionalModules: ModuleDeclaration[]): Promise<void> {
    on?.unmount();
    on = new MountedClient({ additionalModules, fitOnImport: false }).mount();
    await on.client.importText(STORY);
}

beforeEach(async () => {
    await open();
});

afterEach(() => {
    vi.restoreAllMocks();
    on.unmount();
});

function viewOf({ client }: MountedClient): ViewportData {
    return client.getViewState() as ViewportData;
}

function moved(at: ClientPoint, dx: number, dy: number): ClientPoint {
    return { clientX: at.clientX + dx, clientY: at.clientY + dy };
}

function labelEditor(): Element | null {
    return on.query(".djs-direct-editing-parent");
}

function activityPopup(): Element | null {
    return on.query("[data-numbering-popup]");
}

/** Dragging hands out `undefined` before the first drag, `null` after one. */
function holdsADrag(): boolean {
    return Boolean(on.get<Dragging>("dragging").context());
}

function somethingIsOpen(): boolean {
    return (
        labelEditor() !== null ||
        activityPopup() !== null ||
        on.query(".djs-context-pad") !== null ||
        document.querySelector(".djs-popup") !== null ||
        holdsADrag()
    );
}

function paletteEntry(action: string): Element {
    return on.query(`.djs-palette [data-action="${action}"]`)!;
}

function dragTo(from: Element, to: ClientPoint, over?: Element): void {
    const pointer = pressOn(from);
    pointer.moveTo(moved(to, -20, 0), over);
    pointer.moveTo(to, over);
    pointer.release();
}

function doubleClick(target: Element): void {
    target.dispatchEvent(
        new MouseEvent("dblclick", {
            bubbles: true,
            cancelable: true,
            ...centreOf(target),
        }),
    );
}

function dragStart(target: Element): DragEvent {
    const event = new DragEvent("dragstart", {
        bubbles: true,
        cancelable: true,
        ...centreOf(target),
    });
    target.dispatchEvent(event);
    return event;
}

/** Takes back what a walked path left open or in the hand. */
function putDown(): void {
    pressEscape();
    on.get<PopupMenu>("popupMenu").close();
}

/**
 * Walks `path` on the read-only story, where nothing may change or open,
 * then on the editable one, where it changes the story or opens something.
 */
function expectOnlyAnEditableStoryAllows(path: () => void): void {
    const before = on.client.exportText();
    const executed = vi.fn();
    on.get<EventBus>("eventBus").on("commandStack.execute", executed);
    on.get<EventBus>("eventBus").on("commandStack.revert", executed);

    on.client.setReadOnly(true);
    path();
    expect(on.client.exportText()).toBe(before);
    expect(executed).not.toHaveBeenCalled();
    expect(somethingIsOpen()).toBe(false);

    on.client.setReadOnly(false);
    putDown();
    on.select();
    path();
    expect(
        executed.mock.calls.length > 0 || somethingIsOpen(),
        "the path reaches a change on an editable story",
    ).toBe(true);
    putDown();
}

describe("the pointer changes nothing on a read-only story", () => {
    it("dragging an element", () => {
        expectOnlyAnEditableStoryAllows(() =>
            dragTo(on.hitOf(CLERK), on.at(300, 500)),
        );
    });

    it("dragging a selection of several elements", () => {
        expectOnlyAnEditableStoryAllows(() => {
            on.select(CLERK, INVOICE);
            dragTo(on.hitOf(CLERK), on.at(300, 500));
        });
    });

    it("dragging a bendpoint of an activity", () => {
        expectOnlyAnEditableStoryAllows(() => {
            const activity = on.graphics(FILES);
            const start = on.at(275, 188);
            const hit = on.hitOf(FILES);
            hit.dispatchEvent(
                new MouseEvent("mouseover", { bubbles: true, ...start }),
            );
            const pointer = pressOn(hit, on.at(290, 188));
            pointer.moveTo(on.at(300, 280), activity);
            pointer.moveTo(on.at(300, 300), on.emptyCanvas());
            pointer.release();
        });
    });

    it("dragging a segment of an activity", () => {
        expectOnlyAnEditableStoryAllows(() => {
            const pointer = pressOn(on.hitOf(FILES), on.at(362, 188));
            pointer.moveTo(on.at(362, 280));
            pointer.moveTo(on.at(362, 300));
            pointer.release();
        });
    });

    it("dragging a group by its resize handle", () => {
        expectOnlyAnEditableStoryAllows(() => {
            on.select(TEAM);
            const handle = on.query(".djs-resizer-se .djs-resizer-hit");
            if (!handle) return;
            dragTo(handle, on.at(600, 560));
        });
    });

    it("clicking a palette entry and then the canvas", () => {
        expectOnlyAnEditableStoryAllows(() => {
            const pointer = clickOn(paletteEntry("domainStory-actorPerson"));
            pointer.moveTo(on.at(600, 400), on.emptyCanvas());
            pointer.moveTo(on.at(610, 400), on.emptyCanvas());
            pointer.release();
        });
    });

    it("dragging a palette entry onto the canvas", () => {
        expectOnlyAnEditableStoryAllows(() => {
            const event = dragStart(paletteEntry("domainStory-group"));
            expect(event.defaultPrevented).toBe(true);
        });
    });

    it("clicking a palette entry without a pointer", () => {
        expectOnlyAnEditableStoryAllows(() =>
            clickWithoutPointer(paletteEntry("domainStory-actorPerson")),
        );
    });

    it("the space tool of the palette", () => {
        expectOnlyAnEditableStoryAllows(() => {
            clickOn(paletteEntry("space-tool"));
        });
    });

    it.each([
        ["an actor", CLERK],
        ["a work object", INVOICE],
        ["an activity", FILES],
        ["a group", TEAM],
    ])("double-clicking %s", (_what, id) => {
        expectOnlyAnEditableStoryAllows(() => doubleClick(on.hitOf(id)));
    });
});

describe("the keys change nothing on a read-only story", () => {
    it.each<[string, KeyboardEventInit, string]>([
        ["E", { key: "e", code: "KeyE" }, CLERK],
        ["E on an activity", { key: "e", code: "KeyE" }, FILES],
        ["Delete", { key: "Delete", code: "Delete" }, CLERK],
        ["Backspace", { key: "Backspace", code: "Backspace" }, CLERK],
        ["cut", { key: "x", code: "KeyX", ...primaryModifier() }, CLERK],
        ["duplicate", { key: "d", code: "KeyD", ...primaryModifier() }, CLERK],
        ["S for the space tool", { key: "s", code: "KeyS" }, CLERK],
    ])("%s", (_name, key, id) => {
        expectOnlyAnEditableStoryAllows(() => {
            on.select(id);
            const context = on.query(".djs-context-pad");
            on.pressKey(key);
            // The pad of the selection alone proves no path.
            if (context) on.select();
        });
    });

    it("paste", () => {
        on.select(CLERK);
        on.pressKey({ key: "c", code: "KeyC", ...primaryModifier() });

        expectOnlyAnEditableStoryAllows(() => {
            on.select();
            on.pressKey({ key: "v", code: "KeyV", ...primaryModifier() });
        });
    });

    it("undo", () => {
        on.get<DomainStoryModeling>("modeling").moveShape(on.shape(CLERK), {
            x: 0,
            y: 40,
        });

        expectOnlyAnEditableStoryAllows(() => {
            on.pressKey({ key: "z", code: "KeyZ", ...primaryModifier() });
        });
    });

    it("redo", () => {
        on.get<DomainStoryModeling>("modeling").moveShape(on.shape(CLERK), {
            x: 0,
            y: 40,
        });
        on.get<CommandStack>("commandStack").undo();

        expectOnlyAnEditableStoryAllows(() => {
            on.pressKey({ key: "y", code: "KeyY", ...primaryModifier() });
        });
    });

    it("moving the selection with the arrow keys of an added module", async () => {
        await open(KeyboardMoveSelectionModule);

        expectOnlyAnEditableStoryAllows(() => {
            on.select(CLERK);
            on.pressKey({ key: "ArrowRight", code: "ArrowRight" });
            on.select();
        });
    });

    it("a refused key goes on to the page", () => {
        const heardOutside = vi.fn();
        on.host.addEventListener("keydown", heardOutside);
        on.client.setReadOnly(true);

        const event = on.pressKey({
            key: "z",
            code: "KeyZ",
            ...primaryModifier(),
        });

        expect(heardOutside).toHaveBeenCalledOnce();
        expect(event.defaultPrevented).toBe(false);
    });
});

describe("the context pad and what it opens stay shut on a read-only story", () => {
    it.each([[[CLERK]], [[INVOICE]], [[FILES]], [[TEAM]], [[CLERK, INVOICE]]])(
        "selecting %s",
        (ids) => {
            expectOnlyAnEditableStoryAllows(() => on.select(...ids));
        },
    );

    /** A module that holds a service calls it past the pad and the palette. */
    it("connecting", () => {
        expectOnlyAnEditableStoryAllows(() => {
            const at = centreOf(on.hitOf(CLERK));
            on.get<Connect>("connect").start(
                new MouseEvent("mousedown", at),
                on.shape(CLERK),
            );
        });
    });

    it("the replace menu", () => {
        expectOnlyAnEditableStoryAllows(() =>
            on
                .get<PopupMenu>("popupMenu")
                .open(on.shape(CLERK), "ds-replace", { x: 10, y: 10 }),
        );
    });

    it("the color picker", () => {
        on.client.setReadOnly(true);
        on.select(CLERK);
        const coordinator = on.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
        expect(coordinator.request(on.shape(CLERK))).toBe(false);

        on.client.setReadOnly(false);
        expect(coordinator.request(on.shape(CLERK))).toBe(true);
    });

    it("no handle to pull is drawn, neither for a selection nor under the pointer", () => {
        on.client.setReadOnly(true);

        on.select(TEAM);
        expect(on.query(".djs-resizer")).toBeNull();
        on.select(FILES);
        on.hitOf(FILES).dispatchEvent(
            new MouseEvent("mouseover", { bubbles: true, ...on.at(362, 188) }),
        );
        on.hitOf(FILES).dispatchEvent(
            new MouseEvent("mousemove", { bubbles: true, ...on.at(362, 188) }),
        );
        expect(on.query(".djs-bendpoints")).toBeNull();
    });
});

describe("a module's own way to a change is refused on a read-only story", () => {
    function moduleOf(
        names: string[],
        set: (service: never) => void,
    ): ModuleDeclaration {
        return { __init__: [Object.assign(set, { $inject: names })] };
    }

    it("a registered editor action the core does not know", async () => {
        const run = vi.fn();
        await open(
            moduleOf(["editorActions"], (actions: EditorActions) =>
                actions.register({ hostTidyUp: run } as never),
            ),
        );
        const actions = on.get<EditorActions>("editorActions");

        on.client.setReadOnly(true);
        actions.trigger("hostTidyUp", {});
        expect(run).not.toHaveBeenCalled();

        on.client.setReadOnly(false);
        actions.trigger("hostTidyUp", {});
        expect(run).toHaveBeenCalledOnce();
    });

    it("a palette entry the core does not know", async () => {
        const run = vi.fn();
        await open(
            moduleOf(["palette"], (palette: Palette) =>
                palette.registerProvider({
                    getPaletteEntries: () => ({
                        "host-stamp": {
                            group: "tools",
                            className: "host-stamp",
                            action: { click: run },
                        },
                    }),
                } as never),
            ),
        );

        on.client.setReadOnly(true);
        clickOn(paletteEntry("host-stamp"));
        expect(run).not.toHaveBeenCalled();

        on.client.setReadOnly(false);
        clickOn(paletteEntry("host-stamp"));
        expect(run).toHaveBeenCalledOnce();
    });

    it("a key binding the core does not know", async () => {
        const run = vi.fn();
        await open(
            moduleOf(["keyboard"], (keyboard: Keyboard) =>
                keyboard.addListener(5000, (event: any) => {
                    if (event.keyEvent.key === "q") run();
                }),
            ),
        );

        on.client.setReadOnly(true);
        on.pressKey({ key: "q", code: "KeyQ" });
        expect(run).not.toHaveBeenCalled();

        on.client.setReadOnly(false);
        on.pressKey({ key: "q", code: "KeyQ" });
        expect(run).toHaveBeenCalledOnce();
    });

    it("a tool the core does not know, although a listener before it says yes", async () => {
        await open(
            moduleOf(["eventBus"], (eventBus: EventBus) =>
                eventBus.on("drag.init", 2000, () => true),
            ),
        );
        const dragging = on.get<Dragging>("dragging");
        const start = () =>
            dragging.init(
                new MouseEvent("mousedown", on.at(600, 400)),
                "host.stamp",
                { autoActivate: true },
            );

        on.client.setReadOnly(true);
        start();
        expect(holdsADrag()).toBe(false);

        on.client.setReadOnly(false);
        start();
        expect(holdsADrag()).toBe(true);
        putDown();
    });

    it("a rule the core does not know", async () => {
        class StampRules extends RuleProvider {
            static override $inject = ["eventBus"];
            override init(): void {
                this.addRule("host.stamp", 10_000, () => true);
            }
        }
        await open({
            __init__: ["stampRules"],
            stampRules: ["type", StampRules],
        });
        const rules = on.get<Rules>("rules");

        on.client.setReadOnly(true);
        expect(rules.allowed("host.stamp", {})).toBe(false);

        on.client.setReadOnly(false);
        expect(rules.allowed("host.stamp", {})).toBe(true);
    });

    it("a command throws, and the history can be read but not walked", () => {
        const modeling = on.get<DomainStoryModeling>("modeling");
        const commandStack = on.get<CommandStack>("commandStack");
        modeling.moveShape(on.shape(CLERK), { x: 0, y: 40 });
        const before = on.client.exportText();

        on.client.setReadOnly(true);
        expect(() =>
            modeling.moveShape(on.shape(CLERK), { x: 0, y: 40 }),
        ).toThrow("read-only");
        expect(commandStack.canUndo()).toBe(false);
        commandStack.undo();
        expect(commandStack.canRedo()).toBe(false);
        commandStack.redo();
        expect(on.client.exportText()).toBe(before);

        on.client.setReadOnly(false);
        expect(commandStack.canUndo()).toBe(true);
        modeling.moveShape(on.shape(CLERK), { x: 0, y: 40 });
        expect(on.client.exportText()).not.toBe(before);
    });

    it("a paste and a bendpoint move that a module starts", () => {
        on.select(CLERK);
        on.pressKey({ key: "c", code: "KeyC", ...primaryModifier() });
        on.client.setReadOnly(true);

        on.get<CopyPaste>("copyPaste").paste({} as never);
        expect(holdsADrag()).toBe(false);
        on.get<BendpointMove>("bendpointMove").start(
            new MouseEvent("mousedown", on.at(290, 188)),
            on.element(FILES) as Connection,
            1,
            true,
        );
        expect(holdsADrag()).toBe(false);
    });
});

describe("what the user can still do with a read-only story", () => {
    let before: string;

    beforeEach(() => {
        before = on.client.exportText();
        on.client.setReadOnly(true);
    });

    afterEach(() => {
        expect(on.client.exportText()).toBe(before);
    });

    it("selects by a click and all by a key", () => {
        clickOn(on.hitOf(CLERK));
        expect(on.selectedIds()).toEqual([CLERK]);
        expect(on.client.elements.selection()).toEqual([CLERK]);

        on.pressKey({ key: "a", code: "KeyA", ...primaryModifier() });
        expect(on.selectedIds().sort()).toEqual(
            [CLERK, INVOICE, FILES, TEAM].sort(),
        );
    });

    it.each([
        [
            "the palette",
            () => {
                clickOn(paletteEntry("lasso-tool")).moveTo(
                    on.at(110, 110),
                    on.emptyCanvas(),
                );
            },
        ],
        [
            "the key L",
            () => {
                on.pressKey({ key: "l", code: "KeyL" });
            },
        ],
    ])("selects with the lasso from %s", (_from, arm) => {
        arm();
        const pointer = pressOn(on.emptyCanvas(), on.at(120, 120));
        pointer.moveTo(on.at(200, 200));
        pointer.moveTo(on.at(320, 300));
        pointer.release();

        expect(on.selectedIds()).toEqual([CLERK]);
    });

    it.each([
        ["the empty canvas", () => on.emptyCanvas()],
        ["an element", () => on.hitOf(CLERK)],
        ["an activity", () => on.hitOf(FILES)],
    ])("pans by dragging %s, which is no gesture", (_what, target) => {
        const viewport = viewOf(on);
        const running = vi.fn();
        on.client.interaction.onChange(running);

        const pointer = pressOn(target());
        const at = centreOf(target());
        pointer.moveTo(moved(at, 30, 30));
        pointer.moveTo(moved(at, 60, 60));
        pointer.release();

        expect(viewOf(on).x).toBeCloseTo(viewport.x - 60);
        expect(running).not.toHaveBeenCalled();
    });

    it("pans with the hand tool", () => {
        const viewport = viewOf(on);

        on.pressKey({ key: "h", code: "KeyH" });
        const pointer = pressOn(on.emptyCanvas(), on.at(600, 400));
        pointer.release();
        pressOn(on.emptyCanvas(), on.at(600, 400)).moveTo(on.at(560, 380));
        expect(viewOf(on).x).not.toBe(viewport.x);
        pressEscape();
    });

    it("zooms and pans by key and wheel", () => {
        const { width, x } = viewOf(on);

        on.pressKey({ key: "-", code: "Minus", ...primaryModifier() });
        expect(viewOf(on).width).toBeGreaterThan(width);
        on.pressKey({ key: "0", code: "Digit0", ...primaryModifier() });
        expect(viewOf(on).width).toBeCloseTo(width);
        on.pressKey({
            key: "ArrowLeft",
            code: "ArrowLeft",
            ...primaryModifier(),
        });
        expect(viewOf(on).x).toBeLessThan(x);
        const { y } = viewOf(on);
        on.svg.dispatchEvent(
            new WheelEvent("wheel", {
                deltaY: 100,
                bubbles: true,
                cancelable: true,
            }),
        );
        expect(viewOf(on).y).not.toBe(y);
    });

    it("copies, for a paste after the unlock", () => {
        on.select(CLERK);
        on.pressKey({ key: "c", code: "KeyC", ...primaryModifier() });

        expect(on.get<Clipboard>("clipboard").isEmpty()).toBe(false);
    });

    it("replays the story and exports it as an image", async () => {
        const { extensions } = on.client;
        expect(extensions.startReplay()).toMatchObject({ active: true });
        extensions.stopReplay();
        expect((await extensions.exportSVG()).svg).toContain("Invoice");
    });

    it("changes the view through a host's minimap", async () => {
        await open(MinimapModule);
        before = on.client.exportText();
        on.client.setReadOnly(true);
        const { x } = viewOf(on);

        on.get<{ open(): void }>("minimap").open();
        const map = on.query(".djs-minimap .map svg")!;
        const { left, top } = map.getBoundingClientRect();
        map.dispatchEvent(
            new MouseEvent("mousedown", {
                bubbles: true,
                cancelable: true,
                clientX: left + 5,
                clientY: top + 5,
            }),
        );

        expect(viewOf(on).x).not.toBe(x);
    });
});

describe("unlocking gives the editor back", () => {
    it("opens the context pad and the resize handles of what is selected", () => {
        on.select(TEAM);
        on.client.setReadOnly(true);
        expect(on.selectedIds()).toEqual([TEAM]);
        expect(on.query(".djs-context-pad")).toBeNull();
        expect(on.query(".djs-resizer")).toBeNull();

        on.client.setReadOnly(false);

        expect(on.get<ContextPad>("contextPad").isOpen(on.shape(TEAM))).toBe(
            true,
        );
        expect(on.query(".djs-resizer")).not.toBeNull();
    });

    it("draws the handles of the selected activity again under the pointer", () => {
        on.select(FILES);
        expect(on.query(".djs-bendpoints.selected")).not.toBeNull();
        on.client.setReadOnly(true);
        expect(on.query(".djs-bendpoints")).toBeNull();

        on.client.setReadOnly(false);

        expect(on.query(".djs-bendpoints.selected")).not.toBeNull();
    });

    it("lets the user undo what they did before the lock", () => {
        const before = on.client.exportText();
        on.get<DomainStoryModeling>("modeling").moveShape(on.shape(CLERK), {
            x: 0,
            y: 40,
        });
        on.client.setReadOnly(true);
        on.client.setReadOnly(false);

        on.pressKey({ key: "z", code: "KeyZ", ...primaryModifier() });

        expect(on.client.exportText()).toBe(before);
    });

    it("leaves no refused tool highlighted", () => {
        clickOn(paletteEntry("space-tool"));
        const tools = on.get<ToolManager>("toolManager");
        expect(tools.isActive("space")).toBe(true);

        on.client.setReadOnly(true);

        expect(tools.isActive("space")).toBe(false);
        expect(on.query(".highlighted-entry")).toBeNull();
    });
});
