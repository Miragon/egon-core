import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type CommandStack from "diagram-js/lib/command/CommandStack";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

/**
 * What a host's view change and an import do to an interaction the user has
 * open and not committed: the label editor or the activity popup with typed
 * input (ADR EDT-7). Browser tier: every case imports a story into a real
 * canvas and drives the editors with real pointer and keyboard input
 * (ADR TST-2).
 */

interface ExportedElement {
    readonly id: string;
    readonly name?: string;
    readonly number?: number | null;
}

const HOST_VIEW = { x: 120, y: 80, width: 640, height: 480 };

function exportedElement(
    diagram: TestDiagram,
    id: string,
): ExportedElement | undefined {
    return (
        diagram.client.export().domainStory.businessObjects as ExportedElement[]
    ).find((element) => element.id === id);
}

function hitTarget(diagram: TestDiagram, elementId: string): SVGElement {
    return diagram.container.querySelector(
        `[data-element-id="${elementId}"] .djs-hit`,
    )!;
}

function labelEditor(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    );
}

function activityPopup(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector<HTMLElement>(
        "[data-numbering-popup]",
    );
}

function popupInput(diagram: TestDiagram, name: string): HTMLInputElement {
    return activityPopup(diagram)!.querySelector<HTMLInputElement>(
        `input[name="${name}"]`,
    )!;
}

async function openLabelEditor(
    diagram: TestDiagram,
    elementId: string,
    typed: string,
): Promise<void> {
    await userEvent.dblClick(hitTarget(diagram, elementId), {
        force: true,
    } as never);
    await expect.poll(() => labelEditor(diagram)).not.toBeNull();
    await expect.poll(() => document.activeElement).toBe(labelEditor(diagram));
    await userEvent.fill(labelEditor(diagram)!, typed);
}

async function openActivityPopup(
    diagram: TestDiagram,
    elementId: string,
    typedLabel: string,
): Promise<void> {
    await userEvent.dblClick(hitTarget(diagram, elementId), {
        force: true,
    } as never);
    await expect.poll(() => activityPopup(diagram)).not.toBeNull();
    await userEvent.fill(popupInput(diagram, "label"), typedLabel);
}

/** Enter, once the editor has the focus a user's next key goes to. */
async function confirmLabelEditor(diagram: TestDiagram): Promise<void> {
    await expect.poll(() => document.activeElement).toBe(labelEditor(diagram));
    await userEvent.keyboard("{Enter}");
}

function screenCenter(element: Element): { x: number; y: number } {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function withoutElement(
    document: DomainStoryDocument,
    id: string,
): DomainStoryDocument {
    const elements = document.domainStory.businessObjects as {
        id: string;
        source?: string;
        target?: string;
    }[];
    return {
        ...document,
        domainStory: {
            ...document.domainStory,
            businessObjects: elements.filter(
                (element) =>
                    element.id !== id &&
                    element.source !== id &&
                    element.target !== id,
            ),
        },
    };
}

/** The story as a peer changed it: each listed element with new fields. */
function changedByPeer(
    changes: Record<string, Partial<ExportedElement>>,
): DomainStoryDocument {
    const document = importFixture<DomainStoryDocument>(
        "egn_cinema_story.egn.json",
    );
    return {
        ...document,
        domainStory: {
            ...document.domainStory,
            businessObjects: (
                document.domainStory.businessObjects as ExportedElement[]
            ).map((element) => ({ ...element, ...changes[element.id] })),
        },
    };
}

describe("an interaction the user has open (browser)", () => {
    let diagram: TestDiagram | undefined;
    const hostFields: HTMLInputElement[] = [];

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
        hostFields.splice(0).forEach((field) => field.remove());
    });

    /** A text field of the host's own chrome, outside the canvas. */
    function addHostField(): HTMLInputElement {
        const field = document.createElement("input");
        document.body.appendChild(field);
        hostFields.push(field);
        return field;
    }

    async function cinemaStory(): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(importFixture("egn_cinema_story.egn.json"));
        return diagram;
    }

    describe("a host's view change", () => {
        it("commits no open label editor and keeps its typed input", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );

            await story.events.none("story.changed", () =>
                story.client.setViewport(HOST_VIEW),
            );

            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer",
            );
            expect(labelEditor(story)?.innerText).toBe("Moviegoer at noon");
        });

        it("moves the label editor to its element, where Enter commits the typed input", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );

            story.client.setViewport(HOST_VIEW);

            expect(screenCenter(labelEditor(story)!).x).toBeCloseTo(
                screenCenter(hitTarget(story, "shape_moviegoer")).x,
                0,
            );
            const changed = story.events.next("story.changed");
            await confirmLabelEditor(story);
            await changed;
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer at noon",
            );
            expect(labelEditor(story)).toBeNull();
        });

        it("keeps a trailing space typed into the label editor", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story, "shape_moviegoer", "Moviegoer ");

            story.client.setViewport(HOST_VIEW);
            await expect
                .poll(() => document.activeElement)
                .toBe(labelEditor(story));
            await userEvent.keyboard("at noon{Enter}");

            await expect
                .poll(() => exportedElement(story, "shape_moviegoer")?.name)
                .toBe("Moviegoer at noon");
        });

        it("keeps the label editor focused with the caret where the user put it, so typing goes on there", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );
            await userEvent.keyboard("{ArrowLeft}".repeat("at noon".length));

            story.client.setViewport(HOST_VIEW);

            expect(document.activeElement).toBe(labelEditor(story));
            await userEvent.keyboard("today {Enter}");
            await expect
                .poll(() => exportedElement(story, "shape_moviegoer")?.name)
                .toBe("Moviegoer today at noon");
        });

        it("keeps the caret where the user put it in the activity popup's label field", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");
            await userEvent.keyboard("{Home}");

            story.client.setViewport(HOST_VIEW);

            expect(document.activeElement).toBe(popupInput(story, "label"));
            await userEvent.keyboard("Customer ");
            expect(popupInput(story, "label").value).toBe("Customer pays for");
        });

        it("keeps the focus in the activity popup's sequence number field, so a typed digit lands there", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");
            await userEvent.click(popupInput(story, "index"));
            await expect
                .poll(() => document.activeElement)
                .toBe(popupInput(story, "index"));

            story.client.setViewport(HOST_VIEW);

            expect(document.activeElement).toBe(popupInput(story, "index"));
            await userEvent.keyboard("7");
            expect(popupInput(story, "index").value).toContain("7");
            expect(popupInput(story, "label").value).toBe("pays for");
        });

        it("keeps the caret on an empty line of a label typed over several lines", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story, "shape_moviegoer", "Moviegoer");
            await userEvent.keyboard(
                "{Shift>}{Enter}{Enter}{/Shift}at noon{ArrowUp}",
            );

            story.client.setViewport(HOST_VIEW);

            await userEvent.keyboard("today{Enter}");
            await expect
                .poll(() => exportedElement(story, "shape_moviegoer")?.name)
                .toBe("Moviegoer\ntoday\nat noon");
        });

        it("leaves the focus in the host's own field when the activity popup did not have it", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");
            const hostField = addHostField();
            // A click outside would confirm the popup; the host focuses its
            // field itself, as a keyboard shortcut of its chrome does.
            hostField.focus();

            story.client.setViewport(HOST_VIEW);

            await userEvent.keyboard("query");
            expect(hostField.value).toBe("query");
            expect(popupInput(story, "label").value).toBe("pays for");
        });

        it("commits no open label editor when fitToScreen fits the story", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );

            await story.events.none("story.changed", () =>
                story.client.fitToScreen(),
            );

            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer",
            );
            expect(labelEditor(story)?.innerText).toBe("Moviegoer at noon");
        });

        it("closes an open label editor without committing it when the host changes the story", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );
            const changed = story.events.next("story.changed");

            story.client.renameLabels([
                {
                    category: "workObject",
                    originalLabel: "Ticket",
                    label: "Pass",
                },
            ]);

            await changed;
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer",
            );
            expect(labelEditor(story)).toBeNull();
        });

        it("commits no open activity popup, keeps its input and moves it with its activity", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");
            const popupBefore = screenCenter(activityPopup(story)!);
            const activityBefore = screenCenter(
                hitTarget(story, "connection_2"),
            );

            await story.events.none("story.changed", () =>
                story.client.setViewport(HOST_VIEW),
            );

            expect(exportedElement(story, "connection_2")?.name).toBe(
                "buys ticket from",
            );
            expect(popupInput(story, "label").value).toBe("pays for");
            const activityAfter = screenCenter(
                hitTarget(story, "connection_2"),
            );
            const popupAfter = screenCenter(activityPopup(story)!);
            expect(popupAfter.x - popupBefore.x).toBeCloseTo(
                activityAfter.x - activityBefore.x,
                0,
            );
            expect(popupAfter.y - popupBefore.y).toBeCloseTo(
                activityAfter.y - activityBefore.y,
                0,
            );
        });
    });

    describe("an import", () => {
        it("reopens the label editor with its typed input on the element with the same id, committing nothing", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );

            await story.events.none("story.changed", () =>
                story.client.import(importFixture("egn_cinema_story.egn.json")),
            );

            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer",
            );
            expect(
                story.services.get<CommandStack>("commandStack").canUndo(),
            ).toBe(false);
            expect(labelEditor(story)?.innerText).toBe("Moviegoer at noon");
            const changed = story.events.next("story.changed");
            await confirmLabelEditor(story);
            await changed;
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer at noon",
            );
        });

        it("closes the label editor of an element the imported story lacks, committing nothing", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );
            const withoutMoviegoer = withoutElement(
                importFixture("egn_cinema_story.egn.json"),
                "shape_moviegoer",
            );

            await story.events.none("story.changed", () =>
                story.client.import(withoutMoviegoer),
            );

            expect(labelEditor(story)).toBeNull();
            expect(exportedElement(story, "shape_moviegoer")).toBeUndefined();
        });

        it("that is rejected leaves the label editor open with its typed input", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );

            expect(() =>
                story.client.import({
                    domainStory: { businessObjects: [{ id: "shape_1" }] },
                } as unknown as DomainStoryDocument),
            ).toThrow();

            expect(labelEditor(story)?.innerText).toBe("Moviegoer at noon");
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer",
            );
        });

        it("reopens the activity popup with its input, committing nothing", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");

            await story.events.none("story.changed", () =>
                story.client.import(importFixture("egn_cinema_story.egn.json")),
            );

            expect(exportedElement(story, "connection_2")?.name).toBe(
                "buys ticket from",
            );
            expect(popupInput(story, "label").value).toBe("pays for");
            expect(popupInput(story, "index").value).toBe("2");
        });

        it("shows a peer's rename in a label editor the user typed nothing into, so Enter keeps the peer's label", async () => {
            const story = await cinemaStory();
            await userEvent.dblClick(hitTarget(story, "shape_moviegoer"), {
                force: true,
            } as never);
            await expect.poll(() => labelEditor(story)).not.toBeNull();

            story.client.import(
                changedByPeer({ shape_moviegoer: { name: "Viewer" } }),
            );

            expect(labelEditor(story)?.innerText).toBe("Viewer");
            await story.events.none("story.changed", () =>
                confirmLabelEditor(story),
            );
            expect(labelEditor(story)).toBeNull();
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Viewer",
            );
        });

        it("keeps a peer's renumbering under an activity popup where the user typed only the label", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");

            story.client.import(
                changedByPeer({
                    connection_2: { number: 3 },
                    connection_3: { number: 2 },
                }),
            );

            expect(popupInput(story, "label").value).toBe("pays for");
            expect(popupInput(story, "index").value).toBe("3");
            const changed = story.events.next("story.changed");
            await userEvent.click(story.container, {
                position: { x: 5, y: 5 },
            } as never);
            await changed;
            expect(activityPopup(story)).toBeNull();
            expect(exportedElement(story, "connection_2")).toMatchObject({
                name: "pays for",
                number: 3,
            });
            expect(exportedElement(story, "connection_3")?.number).toBe(2);
        });

        it("hands the focus to the label field when the sequence number field it was in is gone", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "connection_2", "pays for");
            await userEvent.click(popupInput(story, "index"));
            await expect
                .poll(() => document.activeElement)
                .toBe(popupInput(story, "index"));

            // From a work object, the activity is no longer numbered.
            story.client.import(
                changedByPeer({
                    connection_2: { source: "shape_movie" } as never,
                }),
            );
            expect(
                activityPopup(story)!.querySelector('input[name="index"]'),
            ).toBeNull();
            expect(popupInput(story, "label").value).toBe("pays for");
            expect(document.activeElement).toBe(popupInput(story, "label"));
            story.client.setViewport(HOST_VIEW);
            expect(popupInput(story, "label").value).toBe("pays for");
        });
    });

    describe("the user's own scroll", () => {
        // diagram-js's default: the editor box is placed in screen
        // coordinates, and a user who scrolls away has left the edit.
        it("commits the open label editor", async () => {
            const story = await cinemaStory();
            await openLabelEditor(
                story,
                "shape_moviegoer",
                "Moviegoer at noon",
            );
            const changed = story.events.next("story.changed");

            const canvasCenter = screenCenter(story.container);
            story.container.querySelector(".djs-container")!.dispatchEvent(
                new WheelEvent("wheel", {
                    deltaY: 120,
                    clientX: canvasCenter.x,
                    clientY: canvasCenter.y,
                    bubbles: true,
                    cancelable: true,
                }),
            );

            await changed;
            expect(exportedElement(story, "shape_moviegoer")?.name).toBe(
                "Moviegoer at noon",
            );
            expect(labelEditor(story)).toBeNull();
        });
    });
});
