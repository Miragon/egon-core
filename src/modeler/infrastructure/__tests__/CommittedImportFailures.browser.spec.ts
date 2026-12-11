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
import { windowErrors } from "../../../__tests__/helpers/windowErrors";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";

/**
 * Once an import has committed, a failure is reported and never turns it
 * into a failed import (ADR ARC-6): a host callback that throws, or one
 * that destroys the client, while the import still publishes. Afterwards
 * no editor session is left behind and the next import runs. Both ways an
 * import commits are covered: applied in place (ADR ARC-8) and the swap.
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

/** Its activity points at a missing element, which the import repairs. */
function damagedStory(title: string, prefix: string): DomainStoryDocument {
    const document = story(title, prefix);
    const activity = document.domainStory.businessObjects.find(
        (record) => (record as { id: string }).id === `${prefix}_writes`,
    ) as { target: string };
    activity.target = "missing";
    return document;
}

/** Counts every editor session the client builds, and those destroyed. */
function sessionProbe(): {
    module: ModuleDeclaration;
    built(): number;
    destroyed(): number;
} {
    let built = 0;
    let destroyed = 0;
    function countSession(eventBus: EventBus): void {
        built += 1;
        eventBus.on("diagram.destroy", () => {
            destroyed += 1;
        });
    }
    countSession.$inject = ["eventBus"];
    return {
        module: { __init__: [countSession] },
        built: () => built,
        destroyed: () => destroyed,
    };
}

function takeTheSwap(diagram: TestDiagram): void {
    swapOnNextImport(diagram.services.get<CommandStack>("commandStack"));
}

function canvasElement(diagram: TestDiagram): SVGSVGElement {
    return diagram.container.querySelector<SVGSVGElement>(
        ".djs-container > svg",
    )!;
}

function editorNodesIn(container: HTMLElement): number {
    return container.querySelectorAll(".djs-container, [data-egon-icons-css]")
        .length;
}

function stagingHosts(): number {
    return document.querySelectorAll("[data-egon-import-candidate]").length;
}

type PublishedEvent = "labels.changed" | "import.repaired";

/** What the committed import publishes, and a document that publishes it. */
const PUBLISHED: readonly [PublishedEvent, typeof story][] = [
    ["labels.changed", story],
    ["import.repaired", damagedStory],
];

const COMMITS: readonly [
    string,
    (diagram: TestDiagram) => void,
    "same" | "replaced",
][] = [
    ["applied in place", () => {}, "same"],
    ["that takes the swap", takeTheSwap, "replaced"],
];

describe.each(COMMITS)(
    "a committed import %s",
    (_commit, prepareCommit, canvasAfter) => {
        const diagrams: TestDiagram[] = [];
        let errors: ReturnType<typeof windowErrors> | undefined;

        afterEach(() => {
            errors?.stop();
            errors = undefined;
            vi.unstubAllGlobals();
            diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        });

        async function mountShowing(probe: ReturnType<typeof sessionProbe>) {
            const diagram = await createTestDiagram({}, [probe.module]);
            diagrams.push(diagram);
            diagram.client.import(story("before", "first"));
            prepareCommit(diagram);
            return diagram;
        }

        describe.each(PUBLISHED)(
            "with a host callback for %s",
            (event, documentFor) => {
                it("that throws is reported, the other callbacks hear it, the import commits and only the live session is left", async () => {
                    const probe = sessionProbe();
                    const reported = vi.fn();
                    vi.stubGlobal("reportError", reported);
                    const diagram = await mountShowing(probe);
                    const svg = canvasElement(diagram);
                    const failure = new Error(`injected ${event} failure`);
                    const heard = vi.fn();
                    diagram.client.on(event, () => {
                        throw failure;
                    });
                    diagram.client.on(event, heard);

                    expect(() =>
                        diagram.client.import(documentFor("after", "second")),
                    ).not.toThrow();

                    expect(reported).toHaveBeenCalledTimes(1);
                    expect(reported).toHaveBeenCalledWith(failure);
                    expect(heard).toHaveBeenCalledTimes(1);
                    expect(diagram.client.export().domainStory.title).toBe(
                        "after",
                    );
                    expect(canvasElement(diagram) === svg).toBe(
                        canvasAfter === "same",
                    );
                    expect(probe.built() - probe.destroyed()).toBe(1);
                    expect(editorNodesIn(diagram.container)).toBe(2);
                    expect(stagingHosts()).toBe(0);
                });

                it("that throws leaves the next import to run and commit", async () => {
                    const probe = sessionProbe();
                    vi.stubGlobal("reportError", vi.fn());
                    const diagram = await mountShowing(probe);
                    diagram.client.on(event, () => {
                        throw new Error(`injected ${event} failure`);
                    });
                    diagram.client.import(documentFor("after", "second"));

                    diagram.client.import(story("next", "third"));

                    expect(diagram.client.export()).toEqual(
                        story("next", "third"),
                    );
                    expect(probe.built() - probe.destroyed()).toBe(1);
                    expect(stagingHosts()).toBe(0);
                });

                it("that destroys the client ends the import without an error and leaves no editor session or node behind", async () => {
                    const probe = sessionProbe();
                    const reported = vi.fn();
                    vi.stubGlobal("reportError", reported);
                    const diagram = await mountShowing(probe);
                    diagram.client.on(event, () => diagram.client.destroy());
                    errors = windowErrors();

                    expect(() =>
                        diagram.client.import(documentFor("after", "second")),
                    ).not.toThrow();
                    await diagram.events.flush();

                    expect(reported).not.toHaveBeenCalled();
                    expect(errors.errors).toEqual([]);
                    expect(probe.destroyed()).toBe(probe.built());
                    expect(editorNodesIn(diagram.container)).toBe(0);
                    expect(stagingHosts()).toBe(0);
                    expect(() =>
                        diagram.client.import(story("next", "third")),
                    ).toThrow("EgonClient has been destroyed");
                });
            },
        );
    },
);
