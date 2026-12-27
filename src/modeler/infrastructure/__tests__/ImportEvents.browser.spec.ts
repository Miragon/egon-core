import { afterEach, describe, expect, it, vi } from "vitest";
import type { Injector, ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import { swapOnNextImport } from "../../../__tests__/helpers/swapOnNextImport";
import { windowErrors } from "../../../__tests__/helpers/windowErrors";
import { EgonClient } from "../../service/EgonClient";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import {
    createCollaborativeModeler,
    type CollaborativeClientWithExtensions,
} from "../collaborative/createCollaborativeModeler";

/**
 * Every import tells its start and its end on the event bus of the live
 * editor session as `import.render.start` and `import.done`, the names
 * bpmn-js gave them, so an extension module can tell the import's view
 * changes and element events from the user's (ADR ARC-10).
 *
 * Browser tier (ADR TST-2): every case imports into a real canvas.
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

/** An older file whose activity points at an element it lacks. */
function damagedOlderStory(): DomainStoryDocument {
    const document = story("after", "second");
    const activity = document.domainStory.businessObjects.find(
        (record) => (record as { id: string }).id === "second_writes",
    ) as { target: string };
    activity.target = "missing";
    return {
        ...document,
        domainStory: { ...document.domainStory, version: "3.0.0" },
    };
}

const DAMAGED_OLDER_STORY_WARNINGS = [
    "Migrated the story document from EGN 3.0.0 to EGN 4.0.0.",
    "Dropped the connection second_writes: its source or target is not in the story document.",
];

const FOLLOWED = [
    "import.render.start",
    "canvas.viewbox.changed",
    "diagram.clear",
    "dst.import.committed",
    "dst.session.live",
    "import.done",
    "diagram.destroy",
] as const;

type Followed = (typeof FOLLOWED)[number];

interface Heard {
    /** The session's place in the order the client built them. */
    readonly session: number;
    readonly name: Followed;
    readonly event: { warnings?: unknown; error?: unknown };
}

/**
 * An extension module that records, for every editor session, the events a
 * module reads an import from, runs `react` in its listener, and can make
 * every drawing in the first session fail.
 */
function importProbe(): {
    module: ModuleDeclaration;
    heard: Heard[];
    sessions: Injector[];
    reactions: Partial<Record<Followed, () => unknown>>;
    failInFirstSession: { ids: Set<string>; everyShape: boolean };
} {
    const heard: Heard[] = [];
    const sessions: Injector[] = [];
    const reactions: Partial<Record<Followed, () => unknown>> = {};
    const failInFirstSession = { ids: new Set<string>(), everyShape: false };
    function record(injector: Injector, eventBus: EventBus): void {
        const session = sessions.length;
        sessions.push(injector);
        for (const name of FOLLOWED) {
            eventBus.on(name, (event: Heard["event"]) => {
                heard.push({ session, name, event });
                return reactions[name]?.();
            });
        }
        eventBus.on("shape.added", (event: { element: Shape }) => {
            const { id } = event.element;
            if (
                session === 0 &&
                !id.startsWith("__implicitroot") &&
                (failInFirstSession.everyShape ||
                    failInFirstSession.ids.has(id))
            ) {
                throw new Error(`injected at ${id}`);
            }
        });
    }
    record.$inject = ["injector", "eventBus"];
    return {
        module: { __init__: [record] },
        heard,
        sessions,
        reactions,
        failInFirstSession,
    };
}

type Probe = ReturnType<typeof importProbe>;

/** One facade over the engine, as a case drives it. */
interface Client {
    /** Settles once the import is over. */
    import(document: DomainStoryDocument): Promise<unknown>;
    title(): string;
    destroy(): void;
}

interface Facade {
    readonly name: string;
    /** Whether the facade fits the view after an accepted import. */
    readonly fits: boolean;
    readonly mount: (
        container: HTMLElement,
        modules: ModuleDeclaration[],
    ) => Promise<Client>;
}

const FACADES: readonly Facade[] = [
    {
        name: "EgonClient",
        fits: false,
        mount: async (container, modules) => {
            const client = await EgonClient.create({ container }, modules);
            return {
                import: async (document) => client.import(document),
                title: () => client.export().domainStory.title,
                destroy: () => client.destroy(),
            };
        },
    },
    {
        name: "the collaborative client",
        fits: true,
        mount: async (container, additionalModules) => {
            const client = createCollaborativeModeler({ additionalModules });
            client.attachTo(container);
            return {
                import: (document) =>
                    client.importText(JSON.stringify(document)),
                title: () => JSON.parse(client.exportText()).domainStory.title,
                destroy: () => client.destroy(),
            };
        },
    },
];

const cleanups: (() => void)[] = [];

afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
});

function containerOf(size: { width: string; height: string }): HTMLElement {
    const container = document.createElement("div");
    Object.assign(container.style, size);
    document.body.appendChild(container);
    cleanups.push(() => container.remove());
    return container;
}

const names = (heard: readonly Heard[]): string[] =>
    heard.map(({ session, name }) => `${session} ${name}`);

const importEvents = (heard: readonly Heard[]): Heard[] =>
    heard.filter(({ name }) => name.startsWith("import."));

describe.each(FACADES)("an import through $name", (facade) => {
    /** A client that shows a story, with nothing heard yet. */
    async function mountShowing(
        probe: Probe,
        before = story("before", "first"),
    ): Promise<{ client: Client; container: HTMLElement }> {
        const container = containerOf({ width: "800px", height: "600px" });
        const client = await facade.mount(container, [probe.module]);
        cleanups.unshift(() => client.destroy());
        await client.import(before);
        probe.heard.length = 0;
        return { client, container };
    }

    it("fires its start before the first view change and the clear, and its end after the last view change, once each and only in the live session", async () => {
        const probe = importProbe();
        const { client } = await mountShowing(probe);

        await client.import(story("after", "second"));

        // Session 1 was the first import's rehearsal, session 2 is this one's,
        // where the import changes the view first.
        expect(names(probe.heard)).toEqual([
            "0 import.render.start",
            "2 canvas.viewbox.changed",
            "0 diagram.clear",
            "0 dst.import.committed",
            "2 diagram.destroy",
            ...(facade.fits ? ["0 canvas.viewbox.changed"] : []),
            "0 import.done",
        ]);
        const { event } = probe.heard[probe.heard.length - 1]!;
        expect(event.warnings).toEqual([]);
        expect("error" in event).toBe(false);
    });

    it("hands its end the warnings of a migration and of each connection it dropped", async () => {
        const probe = importProbe();
        const { client } = await mountShowing(probe);

        await client.import(damagedOlderStory());

        expect(importEvents(probe.heard)[1]!.event.warnings).toEqual(
            DAMAGED_OLDER_STORY_WARNINGS,
        );
    });

    it("that the rehearsal rejects fires its end with the error, and the story stays as it was", async () => {
        const probe = importProbe();
        const { client } = await mountShowing(probe);

        const error = await client
            .import({ iconSet: {}, domainStory: {} } as never)
            .catch((reason: unknown) => reason);

        expect(error).toBeInstanceOf(Error);
        expect(
            names(probe.heard.filter(({ session }) => session === 0)),
        ).toEqual(["0 import.render.start", "0 import.done"]);
        const { event } = importEvents(probe.heard)[1]!;
        expect(event.error).toBe(error);
        expect(event.warnings).toEqual([]);
        expect(client.title()).toBe("before");
    });

    it("whose drawing fails and is redrawn fires its end with the error, and the story stays as it was", async () => {
        const probe = importProbe();
        const { client } = await mountShowing(probe);
        probe.failInFirstSession.ids.add("second_actor");

        await expect(client.import(story("after", "second"))).rejects.toThrow(
            "injected at second_actor",
        );

        const [started, done, ...more] = importEvents(probe.heard);
        expect(names([started!, done!])).toEqual([
            "0 import.render.start",
            "0 import.done",
        ]);
        expect(more).toEqual([]);
        expect(done!.event).toMatchObject({
            error: expect.objectContaining({
                message: "injected at second_actor",
            }),
            warnings: [],
        });
        expect(client.title()).toBe("before");
    });

    it("that takes the swap fires its end in the session it promoted, after that one heard that it is live", async () => {
        const probe = importProbe();
        const { client } = await mountShowing(probe);
        const promoted = probe.sessions.length;
        swapOnNextImport(probe.sessions[0]!.get<CommandStack>("commandStack"));

        await client.import(story("after", "second"));

        expect(names(importEvents(probe.heard))).toEqual([
            "0 import.render.start",
            `${promoted} import.done`,
        ]);
        const inPromoted = names(
            probe.heard.filter(({ session }) => session === promoted),
        );
        expect(inPromoted[inPromoted.length - 1]).toBe(
            `${promoted} import.done`,
        );
        expect(inPromoted.indexOf(`${promoted} dst.session.live`)).toBe(
            inPromoted.length - (facade.fits ? 4 : 3),
        );
    });

    it("that ends in the last fallback fires its end, with the error, in the session rebuilt from the previous story", async () => {
        vi.stubGlobal("reportError", vi.fn());
        const probe = importProbe();
        const { client } = await mountShowing(probe);
        const rebuilt = probe.sessions.length + 1;
        probe.failInFirstSession.everyShape = true;

        await expect(client.import(story("after", "second"))).rejects.toThrow(
            "injected at second_actor",
        );

        const [started, done, ...more] = importEvents(probe.heard);
        expect(names([started!, done!])).toEqual([
            "0 import.render.start",
            `${rebuilt} import.done`,
        ]);
        expect(more).toEqual([]);
        expect(done!.event.error).toMatchObject({
            message: "injected at second_actor",
        });
        expect(client.title()).toBe("before");
    });

    it.each(["import.render.start", "import.done"] as const)(
        "goes on past a listener that stops %s, which a later listener still hears, and reports the stop",
        async (name) => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const stopper = importProbe();
            const probe = importProbe();
            const container = containerOf({ width: "800px", height: "600px" });
            const client = await facade.mount(container, [
                stopper.module,
                probe.module,
            ]);
            cleanups.unshift(() => client.destroy());
            stopper.reactions[name] = () => ({ stopped: true });

            await client.import(story("after", "second"));

            expect(names(importEvents(probe.heard))).toEqual([
                "0 import.render.start",
                "0 import.done",
            ]);
            expect(client.title()).toBe("after");
            expect(reported).toHaveBeenCalledTimes(1);
            expect(reported.mock.calls[0]![0]).toMatchObject({
                message: expect.stringContaining(
                    `An extension module stopped ${name}`,
                ),
            });
        },
    );

    it.each(["import.render.start", "import.done"] as const)(
        "reports a listener that throws on %s and commits",
        async (name) => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const probe = importProbe();
            const { client } = await mountShowing(probe);
            const failure = new Error("injected listener failure");
            probe.reactions[name] = () => {
                throw failure;
            };

            await client.import(story("after", "second"));

            expect(client.title()).toBe("after");
            expect(names(importEvents(probe.heard))).toEqual([
                "0 import.render.start",
                "0 import.done",
            ]);
            expect(reported.mock.calls).toEqual([[failure]]);
        },
    );

    it.each(["import.render.start", "import.done"] as const)(
        "reaches every module on %s, also past one whose listener throws, and reports that one",
        async (name) => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const faulty = importProbe();
            const probe = importProbe();
            const container = containerOf({ width: "800px", height: "600px" });
            const client = await facade.mount(container, [
                faulty.module,
                probe.module,
            ]);
            cleanups.unshift(() => client.destroy());
            const failure = new Error("injected listener failure");
            faulty.reactions[name] = () => {
                throw failure;
            };

            await client.import(story("after", "second"));

            expect(names(importEvents(probe.heard))).toEqual([
                "0 import.render.start",
                "0 import.done",
            ]);
            expect(client.title()).toBe("after");
            expect(reported.mock.calls).toEqual([[failure]]);
        },
    );

    it("whose start's listener destroys the client draws nothing, rejects, and leaves no session behind", async () => {
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const errors = windowErrors();
        cleanups.push(() => errors.stop());
        const probe = importProbe();
        const { client, container } = await mountShowing(probe);
        probe.reactions["import.render.start"] = () => client.destroy();
        const built = probe.sessions.length;

        await expect(client.import(story("after", "second"))).rejects.toThrow(
            /destroyed/,
        );
        await expect
            .poll(() => container.querySelectorAll(".djs-container").length)
            .toBe(0);

        expect(probe.sessions).toHaveLength(built);
        const heard = names(probe.heard);
        expect(heard[heard.length - 1]).toBe("0 diagram.destroy");
        expect(heard).not.toContain("0 diagram.clear");
        expect(reported).not.toHaveBeenCalled();
        expect(errors.errors).toEqual([]);
        expect(
            document.querySelectorAll("[data-egon-import-candidate]"),
        ).toHaveLength(0);
    });

    it("whose end's listener destroys the client has imported, and leaves no session behind", async () => {
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const errors = windowErrors();
        cleanups.push(() => errors.stop());
        const probe = importProbe();
        const { client, container } = await mountShowing(probe);
        probe.reactions["import.done"] = () => client.destroy();

        await client.import(story("after", "second"));
        await expect
            .poll(() => container.querySelectorAll(".djs-container").length)
            .toBe(0);

        const heard = names(probe.heard);
        expect(heard.slice(-2)).toEqual(["0 import.done", "0 diagram.destroy"]);
        expect(reported).not.toHaveBeenCalled();
        expect(errors.errors).toEqual([]);
    });

    it("whose commit's listener destroys the client fires nothing in a session after its destroy", async () => {
        vi.stubGlobal("reportError", vi.fn());
        const probe = importProbe();
        const { client, container } = await mountShowing(probe);
        probe.reactions["dst.import.committed"] = () => client.destroy();

        await client.import(story("after", "second")).catch(() => undefined);
        await expect
            .poll(() => container.querySelectorAll(".djs-container").length)
            .toBe(0);

        const live = names(probe.heard.filter(({ session }) => session === 0));
        expect(live[live.length - 1]).toBe("0 diagram.destroy");
    });
});

describe("EgonClient.import() from a listener of an import's start or end", () => {
    it.each(["import.render.start", "import.done"] as const)(
        "is refused on %s, so no import runs inside another",
        async (name) => {
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const probe = importProbe();
            const container = containerOf({ width: "800px", height: "600px" });
            const client = await EgonClient.create({ container }, [
                probe.module,
            ]);
            cleanups.unshift(() => client.destroy());
            probe.reactions[name] = () =>
                client.import(story("nested", "third"));

            client.import(story("after", "second"));

            expect(names(importEvents(probe.heard))).toEqual([
                "0 import.render.start",
                "0 import.done",
            ]);
            expect(client.export().domainStory.title).toBe("after");
            expect(reported.mock.calls).toEqual([
                [new Error("Cannot start a reentrant import")],
            ]);
            delete probe.reactions[name];
            client.import(story("next", "fourth"));
            expect(client.export().domainStory.title).toBe("next");
        },
    );
});

describe("importText() of the collaborative client", () => {
    function mount(
        probe: Probe,
        size = { width: "800px", height: "600px" },
    ): CollaborativeClientWithExtensions {
        const client = createCollaborativeModeler({
            additionalModules: [probe.module],
        });
        client.attachTo(containerOf(size));
        cleanups.unshift(() => client.destroy());
        return client;
    }

    const text = (title: string, prefix: string): string =>
        JSON.stringify(story(title, prefix));

    it("of a text that does not parse fires its start and its end with the error, and the story stays as it was", async () => {
        const probe = importProbe();
        const client = mount(probe);
        await client.importText(text("before", "first"));
        const before = client.exportText();
        probe.heard.length = 0;

        const error = await client
            .importText("{")
            .catch((reason: unknown) => reason);

        expect(names(probe.heard)).toEqual([
            "0 import.render.start",
            "0 import.done",
        ]);
        expect(error).toBeInstanceOf(Error);
        expect(probe.heard[1]!.event.error).toBe(error);
        expect(probe.heard[1]!.event.warnings).toEqual([]);
        expect(client.exportText()).toBe(before);
    });

    it("fires the start of an import that waits only when it runs, so two of them fire start, done, start, done", async () => {
        const probe = importProbe();
        const client = mount(probe);
        await client.importText(text("before", "first"));
        probe.heard.length = 0;
        let queued: Promise<unknown>[] = [];
        let heardWhenCalled: string[] = [];
        const stop = client.onContentChanged(() => {
            queued = [
                client.importText(text("second", "second")),
                client.importText(text("third", "third")),
            ];
            heardWhenCalled = names(importEvents(probe.heard));
        });

        client.extensions.renameLabels([
            { category: "activity", originalLabel: "writes", label: "signs" },
        ]);
        stop();
        const heardAfterTheAction = names(importEvents(probe.heard));
        await Promise.all(queued);

        expect(queued).toHaveLength(2);
        expect(heardWhenCalled).toEqual([]);
        expect(heardAfterTheAction).toEqual([]);
        expect(names(importEvents(probe.heard))).toEqual([
            "0 import.render.start",
            "0 import.done",
            "0 import.render.start",
            "0 import.done",
        ]);
    });

    it.each(["import.render.start", "import.done"] as const)(
        "from a listener of %s waits until the import that runs has settled",
        async (name) => {
            const probe = importProbe();
            const client = mount(probe);
            let nested: Promise<unknown> | undefined;
            const settled: string[] = [];
            probe.reactions[name] = () => {
                nested ??= client
                    .importText(text("nested", "third"))
                    .then(() => settled.push("nested"));
            };

            await client
                .importText(text("after", "second"))
                .then(() => settled.push("outer"));
            await nested;

            expect(settled).toEqual(["outer", "nested"]);
            expect(names(importEvents(probe.heard))).toEqual([
                "0 import.render.start",
                "0 import.done",
                "0 import.render.start",
                "0 import.done",
            ]);
            expect(client.exportText()).toContain('"title": "nested"');
        },
    );

    it("fires its end with the warnings it resolves with", async () => {
        const probe = importProbe();
        const client = mount(probe);

        const { warnings } = await client.importText(
            JSON.stringify(damagedOlderStory()),
        );

        expect(importEvents(probe.heard)[1]!.event.warnings).toEqual(warnings);
        expect(warnings).toEqual(DAMAGED_OLDER_STORY_WARNINGS);
    });

    it("fires its end in a container without a size too, where the fit still waits", async () => {
        const probe = importProbe();
        const client = mount(probe, { width: "0px", height: "0px" });

        await client.importText(text("after", "second"));

        expect(names(importEvents(probe.heard))).toEqual([
            "0 import.render.start",
            "0 import.done",
        ]);
    });
});
