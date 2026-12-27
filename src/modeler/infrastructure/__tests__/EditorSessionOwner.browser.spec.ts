import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { swapOnNextImport } from "../../../__tests__/helpers/swapOnNextImport";
import { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { HOST_EVENT_DEBOUNCE_CONFIG } from "../../../shared/infrastructure/debounce";
import { DiagramJsEditorSessions } from "../DiagramJsEditorSessions";
import { DiagramJsIconAdapter } from "../DiagramJsIconAdapter";
import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";
import { DiagramJsCollaborativeEngine } from "../collaborative/DiagramJsCollaborativeEngine";
import {
    EditorSessionOwner,
    type EditorSession,
    type SessionChange,
} from "../EditorSessionOwner";

/**
 * Promoting a candidate moves its stylesheet and canvas into the host's
 * container (ADR ARC-6). A move the document refuses must leave the session
 * that was live as it was, so the user keeps seeing and editing it, and the
 * next import still runs.
 *
 * What follows the live session, such as the host's subscriptions, hears
 * from the owner once the import announces that the live session was
 * replaced or drawn again in place (ADR ARC-6, ADR ARC-8).
 *
 * Browser tier (ADR TST-2): the owner builds real diagram-js sessions, and
 * the promotion cases draw a story into a real canvas.
 */

function story(title: string, prefix: string): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor(`${prefix}_actor`, { label: "Alice", at: { x: 200, y: 200 } })
        .workObject(`${prefix}_invoice`, {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .activity(`${prefix}_actor`, `${prefix}_invoice`, {
            id: `${prefix}_writes`,
            label: "writes",
            number: 1,
        })
        .toDocument({});
}

/** The first move a promotion makes is the stylesheet's, the second the canvas's. */
const REFUSED_MOVES: readonly [string, number][] = [
    ["the icon stylesheet", 1],
    ["the canvas", 2],
];

/**
 * Makes the container refuse the `refused`-th node moved into it, and
 * accept every move before and after it.
 */
function refuseMoveInto(container: HTMLElement, refused: number): Error {
    const failure = new Error("injected insertion failure");
    const insertBefore = container.insertBefore.bind(container);
    let moves = 0;
    vi.spyOn(container, "insertBefore").mockImplementation(
        <T extends Node>(node: T, child: Node | null): T => {
            moves += 1;
            if (moves === refused) throw failure;
            return insertBefore(node, child);
        },
    );
    return failure;
}

function stagingHosts(): number {
    return document.querySelectorAll("[data-egon-import-candidate]").length;
}

describe("EditorSessionOwner promoting a candidate", () => {
    let container: HTMLElement | undefined;
    let owner: EditorSessionOwner | undefined;
    let unpromoted: EditorSession | undefined;

    afterEach(() => {
        vi.restoreAllMocks();
        if (unpromoted && owner?.getActiveSession() !== unpromoted) {
            owner?.dispose(unpromoted);
        }
        unpromoted = undefined;
        owner?.destroy();
        container?.remove();
        owner = undefined;
        container = undefined;
    });

    function begin(): {
        port: DiagramJsEditorSessions;
        live: EditorSession;
        candidate: EditorSession;
    } {
        container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        owner = new EditorSessionOwner(container, "800px", "600px");
        const port = new DiagramJsEditorSessions(owner);
        const live = port.active();
        const draw = (session: EditorSession, document: DomainStoryDocument) =>
            port.drawInPlace(port.holdStill(session).still!, {
                story: port.importer(session).prepare(document),
                hostRegistrations: HostIconRegistrations.none(),
            });
        draw(live, story("before", "first"));
        const candidate = owner.createCandidate("rehearsal");
        unpromoted = candidate;
        draw(candidate, story("after", "second"));
        return { port, live, candidate };
    }

    describe.each(REFUSED_MOVES)(
        "when the container refuses %s",
        (_node, refused) => {
            it("throws, keeps the live session active with its stylesheet in effect, and leaves the container as it was", () => {
                const { port, live, candidate } = begin();
                const childrenBefore = Array.from(container!.childNodes);
                const failure = refuseMoveInto(container!, refused);

                expect(() => owner!.promote(candidate)).toThrow(failure);

                expect(owner!.getActiveSession()).toBe(live);
                expect(Array.from(container!.childNodes)).toEqual(
                    childrenBefore,
                );
                expect(live.iconStyleElement.media).toBe("");
                expect(
                    port.exporter(live).createDocument().domainStory.title,
                ).toBe("before");
            });

            it("puts the candidate back into its staging element, with its stylesheet out of effect", () => {
                const { candidate } = begin();
                refuseMoveInto(container!, refused);

                expect(() => owner!.promote(candidate)).toThrow();

                const staging = candidate.stagingHost!;
                expect(staging.isConnected).toBe(true);
                expect(Array.from(staging.childNodes)).toEqual([
                    candidate.iconStyleElement,
                    candidate.canvas.getContainer(),
                ]);
                expect(candidate.iconStyleElement.media).toBe("not all");
            });

            it("promotes the same candidate once the container accepts it again", () => {
                const { port, live, candidate } = begin();
                refuseMoveInto(container!, refused);
                expect(() => owner!.promote(candidate)).toThrow();
                vi.restoreAllMocks();

                const retired = owner!.promote(candidate);
                owner!.dispose(retired);

                expect(retired).toBe(live);
                expect(owner!.getActiveSession()).toBe(candidate);
                expect(Array.from(container!.childNodes)).toEqual([
                    candidate.iconStyleElement,
                    candidate.canvas.getContainer(),
                ]);
                expect(candidate.iconStyleElement.media).toBe("");
                expect(stagingHosts()).toBe(0);
                expect(
                    port.exporter(candidate).createDocument().domainStory.title,
                ).toBe("after");
            });
        },
    );
});

/** Host callbacks are delivered without a debounce window to wait out. */
const UNDEBOUNCED_HOST_EVENTS: ModuleDeclaration = {
    [HOST_EVENT_DEBOUNCE_CONFIG]: ["value", { debounceMs: 0 }],
};

/** Lets a delivery scheduled without a debounce window run. */
const flushHostEvents = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, 0));

describe("EditorSessionOwner announcing a change of the live session", () => {
    let container: HTMLElement | undefined;
    let owner: EditorSessionOwner | undefined;
    let replaced: EditorSession[] = [];
    let followers: { destroy(): void }[] = [];

    afterEach(() => {
        vi.unstubAllGlobals();
        followers.forEach((follower) => follower.destroy());
        followers = [];
        replaced.forEach((session) => owner?.dispose(session));
        replaced = [];
        owner?.destroy();
        container?.remove();
        owner = undefined;
        container = undefined;
    });

    function begin(): {
        owner: EditorSessionOwner;
        first: EditorSession;
        heard: SessionChange[];
    } {
        container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        owner = new EditorSessionOwner(container, "800px", "600px", [
            UNDEBOUNCED_HOST_EVENTS,
        ]);
        const heard: SessionChange[] = [];
        owner.onSessionChanged((change) => heard.push(change));
        return { owner, first: owner.getActiveSession(), heard };
    }

    function promoteNew(subject: EditorSessionOwner): EditorSession {
        const candidate = subject.createCandidate("rehearsal");
        replaced.push(subject.promote(candidate));
        return candidate;
    }

    it("announces a promoted session together with the session it replaced", () => {
        const { owner, first, heard } = begin();
        const second = promoteNew(owner);

        owner.announce(second);

        expect(heard).toEqual([{ previous: first, current: second }]);
    });

    it("announces a session drawn again in place as both the previous and the current session", () => {
        const { owner, first, heard } = begin();

        owner.announce(first);

        expect(heard).toEqual([{ previous: first, current: first }]);
    });

    it("tells no one at the promotion itself", () => {
        const { owner, heard } = begin();

        promoteNew(owner);

        expect(heard).toEqual([]);
    });

    it("names as the previous session the one it announced last, not the one promoted last", () => {
        const { owner, first, heard } = begin();
        promoteNew(owner);
        const third = promoteNew(owner);

        owner.announce(third);
        owner.announce(third);

        expect(heard).toEqual([
            { previous: first, current: third },
            { previous: third, current: third },
        ]);
    });

    it("refuses to announce a session that is not active, and tells no one", () => {
        const { owner, heard } = begin();
        const candidate = owner.createCandidate("rehearsal");
        replaced.push(candidate);

        expect(() => owner.announce(candidate)).toThrow(
            "Only the active editor session can be announced",
        );

        expect(heard).toEqual([]);
    });

    it("reports a listener that throws, and still tells the listeners after it", () => {
        const failure = new Error("injected listener failure");
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const { owner, first } = begin();
        owner.onSessionChanged(() => {
            throw failure;
        });
        const later: SessionChange[] = [];
        owner.onSessionChanged((change) => later.push(change));

        owner.announce(first);

        expect(reported).toHaveBeenCalledWith(failure);
        expect(later).toEqual([{ previous: first, current: first }]);
    });

    it("tells no listener that stopped listening", () => {
        const { owner, first, heard } = begin();
        const stopped: SessionChange[] = [];
        const stop = owner.onSessionChanged((change) => stopped.push(change));

        stop();
        owner.announce(first);

        expect(stopped).toEqual([]);
        expect(heard).toHaveLength(1);
    });

    describe("the host's icon subscriptions", () => {
        function subscribeToIcons(subject: EditorSessionOwner): unknown[] {
            const icons = new DiagramJsIconAdapter(subject);
            followers.push(icons);
            const delivered: unknown[] = [];
            icons.onIconsChanged((iconSet) => delivered.push(iconSet));
            return delivered;
        }

        it("move to a promoted session once it is announced, not at the promotion", async () => {
            const { owner, first } = begin();
            const delivered = subscribeToIcons(owner);
            const second = promoteNew(owner);

            second.eventBus.fire("dst.config.changed", {});
            await flushHostEvents();
            expect(delivered).toHaveLength(0);

            owner.announce(second);
            first.eventBus.fire("dst.config.changed", {});
            second.eventBus.fire("dst.config.changed", {});
            await flushHostEvents();
            expect(delivered).toHaveLength(1);
        });

        it("drop the delivery still pending for the document before once a redraw in place is announced (ADR ARC-8)", async () => {
            const { owner, first } = begin();
            const delivered = subscribeToIcons(owner);

            first.eventBus.fire("dst.config.changed", {});
            owner.announce(first);
            await flushHostEvents();
            expect(delivered).toHaveLength(0);

            first.eventBus.fire("dst.config.changed", {});
            await flushHostEvents();
            expect(delivered).toHaveLength(1);
        });
    });

    it("tells no one once it is destroyed", () => {
        const { owner: destroyed, first, heard } = begin();

        destroyed.destroy();
        owner = undefined;
        destroyed.announce(first);

        expect(heard).toEqual([]);
    });
});

/** A story with one replay step per actor that starts an activity. */
function storyOfSteps(title: string, steps: number): DomainStoryDocument {
    const document = aStory().titled(title);
    for (let step = 1; step <= steps; step += 1) {
        document
            .actor(`actor_${step}`, { at: { x: 200, y: 150 * step } })
            .workObject(`object_${step}`, { at: { x: 450, y: 150 * step } })
            .activity(`actor_${step}`, `object_${step}`, { number: step });
    }
    return document.toDocument({});
}

describe("EditorSessionOwner announcing to what follows a modeler's live session", () => {
    let container: HTMLElement | undefined;
    let owner: EditorSessionOwner | undefined;
    let modeler: DiagramJsModelerAdapter | undefined;
    let replaced: EditorSession[] = [];

    afterEach(() => {
        replaced.forEach((session) => owner?.dispose(session));
        replaced = [];
        modeler?.destroy();
        owner?.destroy();
        container?.remove();
        modeler = undefined;
        owner = undefined;
        container = undefined;
    });

    function mount(document: DomainStoryDocument): {
        modeler: DiagramJsModelerAdapter;
        owner: EditorSessionOwner;
    } {
        container = window.document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        window.document.body.appendChild(container);
        owner = new EditorSessionOwner(container, "800px", "600px", [
            UNDEBOUNCED_HOST_EVENTS,
        ]);
        modeler = new DiagramJsModelerAdapter(owner);
        modeler.import(document);
        return { modeler, owner };
    }

    /** Promotes a candidate showing `document`, and announces nothing. */
    function promoteNew(
        owner: EditorSessionOwner,
        document: DomainStoryDocument,
    ): EditorSession {
        const port = new DiagramJsEditorSessions(owner);
        const candidate = owner.createCandidate("rehearsal");
        port.drawInPlace(port.holdStill(candidate).still!, {
            story: port.importer(candidate).prepare(document),
            hostRegistrations: HostIconRegistrations.none(),
        });
        replaced.push(owner.promote(candidate));
        return candidate;
    }

    describe("the host's modeler subscriptions", () => {
        it("move to a promoted session once it is announced, not at the promotion", async () => {
            const { modeler, owner } = mount(storyOfSteps("before", 1));
            const first = owner.getActiveSession();
            const changed = vi.fn();
            modeler.onStoryChanged(changed);
            const second = promoteNew(owner, storyOfSteps("after", 1));

            second.eventBus.fire("commandStack.changed", {});
            await flushHostEvents();
            expect(changed).not.toHaveBeenCalled();

            owner.announce(second);
            first.eventBus.fire("commandStack.changed", {});
            await flushHostEvents();
            expect(changed).not.toHaveBeenCalled();

            second.eventBus.fire("commandStack.changed", {});
            await flushHostEvents();
            expect(changed).toHaveBeenCalledTimes(1);
        });

        it("drop the delivery still pending for the document before once a redraw in place is announced (ADR ARC-8)", async () => {
            const { modeler, owner } = mount(storyOfSteps("before", 1));
            const live = owner.getActiveSession();
            const changed = vi.fn();
            modeler.onStoryChanged(changed);

            live.eventBus.fire("commandStack.changed", {});
            owner.announce(live);
            await flushHostEvents();
            expect(changed).not.toHaveBeenCalled();

            live.eventBus.fire("commandStack.changed", {});
            await flushHostEvents();
            expect(changed).toHaveBeenCalledTimes(1);
        });
    });

    describe("the replay", () => {
        it("follows a promoted session once it is announced, and stops there, which the host hears", () => {
            const { modeler, owner } = mount(storyOfSteps("before", 1));
            modeler.startReplay();
            const heard = vi.fn();
            modeler.onReplayChanged(heard);
            const second = promoteNew(owner, storyOfSteps("after", 2));
            expect(modeler.getReplayState().active).toBe(true);

            owner.announce(second);

            expect(heard.mock.calls).toEqual([
                [expect.objectContaining({ active: false })],
            ]);
            expect(modeler.startReplay().stepCount).toBe(2);
        });

        it("stops once a redraw in place is announced, keeping the group setting, which the host hears (ADR ARC-8)", () => {
            const { modeler, owner } = mount(storyOfSteps("before", 1));
            modeler.startReplay({ showGroups: true });
            const heard = vi.fn();
            modeler.onReplayChanged(heard);

            owner.announce(owner.getActiveSession());

            expect(heard.mock.calls).toEqual([
                [expect.objectContaining({ active: false, showGroups: true })],
            ]);
        });
    });
});

describe("EditorSessionOwner announcing to the collaborative engine", () => {
    let container: HTMLElement | undefined;
    let engine: DiagramJsCollaborativeEngine | undefined;
    let owner: EditorSessionOwner | undefined;
    let replaced: EditorSession[] = [];

    afterEach(() => {
        vi.restoreAllMocks();
        replaced.forEach((session) => owner?.dispose(session));
        replaced = [];
        engine?.destroy();
        container?.remove();
        engine = undefined;
        owner = undefined;
        container = undefined;
    });

    function mount(): {
        owner: EditorSessionOwner;
        storyChanged: ReturnType<typeof vi.fn>;
        selectionChanged: ReturnType<typeof vi.fn>;
    } {
        container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        const follow = vi.spyOn(
            EditorSessionOwner.prototype,
            "onSessionChanged",
        );
        engine = new DiagramJsCollaborativeEngine(container, {
            undoRedoKeys: true,
        });
        owner = follow.mock.contexts[0] as EditorSessionOwner;
        const storyChanged = vi.fn();
        engine.onStoryChanged(storyChanged);
        const selectionChanged = vi.fn();
        engine.onSelectionChanged(selectionChanged);
        return { owner, storyChanged, selectionChanged };
    }

    function promoteNew(subject: EditorSessionOwner): EditorSession {
        const candidate = subject.createCandidate("rehearsal");
        replaced.push(subject.promote(candidate));
        return candidate;
    }

    it("moves to a promoted session once it is announced, not at the promotion, and reports the emptied selection then", () => {
        const { owner, storyChanged, selectionChanged } = mount();
        const first = owner.getActiveSession();
        const second = promoteNew(owner);

        second.eventBus.fire("commandStack.changed", {});
        expect(storyChanged).not.toHaveBeenCalled();
        expect(selectionChanged).not.toHaveBeenCalled();

        owner.announce(second);
        expect(selectionChanged).toHaveBeenCalledTimes(1);
        first.eventBus.fire("commandStack.changed", {});
        expect(storyChanged).not.toHaveBeenCalled();

        second.eventBus.fire("commandStack.changed", {});
        expect(storyChanged).toHaveBeenCalledTimes(1);
    });

    it("stays on a session drawn again in place once it is announced, and reports no selection again (ADR ARC-8)", () => {
        const { owner, storyChanged, selectionChanged } = mount();
        const live = owner.getActiveSession();

        owner.announce(live);
        expect(selectionChanged).not.toHaveBeenCalled();

        live.eventBus.fire("commandStack.changed", {});
        expect(storyChanged).toHaveBeenCalledTimes(1);
    });
});

/** Counts every editor session the client builds, and those destroyed. */
function sessionProbe(): {
    module: ModuleDeclaration;
    undestroyed(): number;
} {
    let undestroyed = 0;
    function countSession(eventBus: EventBus): void {
        undestroyed += 1;
        eventBus.on("diagram.destroy", () => {
            undestroyed -= 1;
        });
    }
    countSession.$inject = ["eventBus"];
    return {
        module: { __init__: [countSession] },
        undestroyed: () => undestroyed,
    };
}

describe("an import whose swap the container refuses", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        vi.restoreAllMocks();
        diagram?.cleanup();
        diagram = undefined;
    });

    async function showingBefore(probe: ReturnType<typeof sessionProbe>) {
        diagram = await createTestDiagram({}, [probe.module]);
        diagram.client.import(story("before", "first"));
        swapOnNextImport(diagram.services.get<CommandStack>("commandStack"));
        return diagram;
    }

    it.each(REFUSED_MOVES)(
        "refusing %s rejects the import, keeps the document and the canvas, and lets the candidate go",
        async (_node, refused) => {
            const probe = sessionProbe();
            const shown = await showingBefore(probe);
            const before = shown.client.export();
            const childrenBefore = Array.from(shown.container.childNodes);
            const failure = refuseMoveInto(shown.container, refused);

            expect(() => shown.client.import(story("after", "second"))).toThrow(
                failure,
            );

            expect(shown.client.export()).toEqual(before);
            expect(Array.from(shown.container.childNodes)).toEqual(
                childrenBefore,
            );
            expect(
                shown.container.querySelector<HTMLStyleElement>(
                    "[data-egon-icons-css]",
                )!.media,
            ).toBe("");
            expect(probe.undestroyed()).toBe(1);
            expect(stagingHosts()).toBe(0);
        },
    );

    it.each(REFUSED_MOVES)(
        "refusing %s leaves the next import to run and commit",
        async (_node, refused) => {
            const probe = sessionProbe();
            const shown = await showingBefore(probe);
            refuseMoveInto(shown.container, refused);
            expect(() =>
                shown.client.import(story("after", "second")),
            ).toThrow();
            vi.restoreAllMocks();

            shown.client.import(story("next", "third"));

            expect(shown.client.export()).toEqual(story("next", "third"));
            expect(probe.undestroyed()).toBe(1);
            expect(stagingHosts()).toBe(0);
        },
    );
});
