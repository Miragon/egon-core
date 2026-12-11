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
import { DiagramJsEditorSessions } from "../DiagramJsEditorSessions";
import { EditorSessionOwner, type EditorSession } from "../EditorSessionOwner";

/**
 * Promoting a candidate moves its stylesheet and canvas into the host's
 * container (ADR ARC-6). A move the document refuses must leave the session
 * that was live as it was, so the user keeps seeing and editing it, and the
 * next import still runs.
 *
 * Browser tier (ADR TST-2): every case draws a story into a real canvas.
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
        const candidate = owner.createCandidate();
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
