import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { swapOnNextImport } from "../../../__tests__/helpers/swapOnNextImport";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";

/**
 * An extension module is constructed for every editor session, and tells
 * from `editorSessionPurpose` whether its session is the one the user sees
 * (ADR ARC-6). A session that an import promotes hears `dst.session.live`
 * once it is that one.
 *
 * Browser tier (ADR TST-2): every case imports into a real canvas or
 * renders one.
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

interface SeenSession {
    readonly purpose: { readonly current: string };
    readonly inConstructor: string;
    /** The purpose read at each `dst.session.live` of the session. */
    readonly atTheSignal: string[];
    destroyed: boolean;
}

/**
 * An extension module that reads its session's purpose, and can make every
 * drawing in the first session fail, the live one of a client that never
 * fell back.
 */
function purposeProbe(onLive: (event: unknown) => unknown = () => undefined): {
    module: ModuleDeclaration;
    sessions: SeenSession[];
    failInFirstSession: { armed: boolean };
} {
    const sessions: SeenSession[] = [];
    const failInFirstSession = { armed: false };

    class PurposeProbe {
        static $inject = ["editorSessionPurpose", "eventBus"];

        constructor(purpose: { readonly current: string }, eventBus: EventBus) {
            const first = sessions.length === 0;
            const session: SeenSession = {
                purpose,
                inConstructor: purpose.current,
                atTheSignal: [],
                destroyed: false,
            };
            sessions.push(session);
            eventBus.on("dst.session.live", (event: unknown) => {
                session.atTheSignal.push(purpose.current);
                return onLive(event);
            });
            eventBus.on("shape.added", (event: { element: Shape }) => {
                if (
                    first &&
                    failInFirstSession.armed &&
                    !event.element.id.startsWith("__implicitroot")
                ) {
                    throw new Error(`injected at ${event.element.id}`);
                }
            });
            eventBus.on("diagram.destroy", () => {
                session.destroyed = true;
            });
        }
    }

    return {
        module: {
            __init__: ["purposeProbe"],
            purposeProbe: ["type", PurposeProbe],
        },
        sessions,
        failInFirstSession,
    };
}

describe("the purpose of an editor session", () => {
    const diagrams: TestDiagram[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        vi.unstubAllGlobals();
    });

    async function mount(module: ModuleDeclaration): Promise<TestDiagram> {
        const diagram = await createTestDiagram({}, [module]);
        diagrams.push(diagram);
        diagram.client.import(story("before", "first"));
        return diagram;
    }

    function takeTheSwap(diagram: TestDiagram): void {
        swapOnNextImport(diagram.services.get<CommandStack>("commandStack"));
    }

    it("is live for the session the user sees and rehearsal for the candidate of each import", async () => {
        const { module, sessions } = purposeProbe();
        const diagram = await mount(module);

        diagram.client.import(story("after", "second"));

        expect(sessions.map(({ inConstructor }) => inConstructor)).toEqual([
            "live",
            "rehearsal",
            "rehearsal",
        ]);
        expect(sessions.map(({ destroyed }) => destroyed)).toEqual([
            false,
            true,
            true,
        ]);
        expect(sessions[0]!.purpose.current).toBe("live");
    });

    it("is visualExport for the session an SVG and a PNG export render", async () => {
        const { module, sessions } = purposeProbe();
        const diagram = await mount(module);
        sessions.length = 0;

        await diagram.client.exportSVG();
        await diagram.client.exportPNG();

        expect(sessions.map(({ inConstructor }) => inConstructor)).toEqual([
            "visualExport",
            "visualExport",
        ]);
    });

    it("stays what it is when the import rejects the story document in the rehearsal", async () => {
        const { module, sessions } = purposeProbe();
        const diagram = await mount(module);

        expect(() =>
            diagram.client.import({} as DomainStoryDocument),
        ).toThrow();

        expect(sessions[0]!.purpose.current).toBe("live");
    });

    it("cannot be changed by an extension module", async () => {
        const { module, sessions } = purposeProbe();
        await mount(module);
        const [live] = sessions;

        expect(() => {
            (live!.purpose as { current: string }).current = "rehearsal";
        }).toThrow(TypeError);

        expect(live!.purpose.current).toBe("live");
    });

    describe("dst.session.live", () => {
        it("fires neither in a session that is live from the start nor in a candidate that is thrown away", async () => {
            const { module, sessions } = purposeProbe();
            const diagram = await mount(module);

            diagram.client.import(story("after", "second"));
            await diagram.client.exportSVG();

            expect(sessions.map(({ atTheSignal }) => atTheSignal)).toEqual([
                [],
                [],
                [],
                [],
            ]);
        });

        it("fires once in the session an import that takes the swap promotes, which reads live by then", async () => {
            const { module, sessions } = purposeProbe();
            const diagram = await mount(module);
            takeTheSwap(diagram);

            diagram.client.import(story("after", "second"));

            const promoted = sessions[2]!;
            expect(promoted.inConstructor).toBe("rehearsal");
            expect(promoted.atTheSignal).toEqual(["live"]);
            expect(promoted.purpose.current).toBe("live");
            expect(
                sessions.filter(({ destroyed }) => !destroyed),
            ).toStrictEqual([promoted]);
            diagram.client.import(story("next", "third"));
            expect(promoted.atTheSignal).toEqual(["live"]);
            expect(sessions[0]!.atTheSignal).toEqual([]);
        });

        it("fires once in the session the last fallback promotes, which shows the previous story and reads live", async () => {
            vi.stubGlobal("reportError", vi.fn());
            const titlesAtTheSignal: string[] = [];
            const probe = purposeProbe(() => {
                titlesAtTheSignal.push(
                    diagram.client.export().domainStory.title,
                );
            });
            const diagram = await mount(probe.module);
            probe.failInFirstSession.armed = true;

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).toThrow("injected at second_actor");

            const rebuilt = probe.sessions[3]!;
            expect(rebuilt.inConstructor).toBe("rehearsal");
            expect(rebuilt.atTheSignal).toEqual(["live"]);
            expect(rebuilt.purpose.current).toBe("live");
            expect(rebuilt.destroyed).toBe(false);
            expect(titlesAtTheSignal).toEqual(["before"]);
        });

        it("reaches a module whose listener throws or stops it without failing the import, and reports both", async () => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const failure = new Error("injected listener failure");
            const { module, sessions } = purposeProbe((event) => {
                (event as { stopPropagation(): void }).stopPropagation();
                throw failure;
            });
            const diagram = await mount(module);
            takeTheSwap(diagram);

            diagram.client.import(story("after", "second"));

            expect(diagram.client.export().domainStory.title).toBe("after");
            expect(sessions[2]!.atTheSignal).toEqual(["live"]);
            expect(reported.mock.calls.map(([error]) => error)).toEqual([
                expect.objectContaining({
                    message: expect.stringContaining(
                        "An extension module stopped dst.session.live",
                    ),
                }),
                failure,
            ]);
        });

        it("reaches a module after one whose listener throws", async () => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const failure = new Error("injected listener failure");
            const throwAtTheSignal = (eventBus: EventBus): void => {
                eventBus.on("dst.session.live", () => {
                    throw failure;
                });
            };
            throwAtTheSignal.$inject = ["eventBus"];
            const { module, sessions } = purposeProbe();
            const diagram = await createTestDiagram({}, [
                { __init__: [throwAtTheSignal] },
                module,
            ]);
            diagrams.push(diagram);
            takeTheSwap(diagram);

            diagram.client.import(story("after", "second"));

            expect(sessions[1]!.atTheSignal).toEqual(["live"]);
            expect(reported.mock.calls).toEqual([[failure]]);
        });

        it("lets its listener destroy the client, which ends the import without an error and leaves no session behind", async () => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const probe = purposeProbe(() => diagram.client.destroy());
            const diagram = await mount(probe.module);
            takeTheSwap(diagram);

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).not.toThrow();

            expect(reported).not.toHaveBeenCalled();
            expect(probe.sessions.every(({ destroyed }) => destroyed)).toBe(
                true,
            );
            expect(
                diagram.container.querySelectorAll(
                    ".djs-container, [data-egon-icons-css]",
                ),
            ).toHaveLength(0);
        });
    });
});
