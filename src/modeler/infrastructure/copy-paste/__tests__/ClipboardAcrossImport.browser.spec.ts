import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type { Element as CanvasElement } from "diagram-js/lib/model/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { primaryModifier } from "../../../../__tests__/helpers/pointer";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

/**
 * What was copied outlives an import, so a host that applies its own undo,
 * a revert or a peer's edit as an import keeps the user's clipboard, and a
 * paste draws a copied element only with the artwork it was copied with
 * (ADR ICO-7). Browser tier (ADR TST-2): every case imports into a real
 * canvas and pastes through diagram-js's copy-paste.
 */

const PERSON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#1f77b4"/></svg>';
const DOCUMENT =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="#2ca02c"/></svg>';
const FOLDER =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="#d62728"/></svg>';

const PERSON_AND_DOCUMENT = {
    name: "people",
    actors: { Person: PERSON },
    workObjects: { Document: DOCUMENT },
};

const FOLDERS_ONLY = { name: "folders", workObjects: { Folder: FOLDER } };

function invoiceStory(prefix = "first"): DomainStoryDocument {
    return aStory()
        .titled("Filing an invoice")
        .actor(`${prefix}_clerk`, { label: "Clerk", at: { x: 200, y: 200 } })
        .workObject(`${prefix}_invoice`, {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .activity(`${prefix}_clerk`, `${prefix}_invoice`, {
            id: `${prefix}_files`,
            label: "files",
            number: 1,
        })
        .toDocument(PERSON_AND_DOCUMENT);
}

function archiveStory(): DomainStoryDocument {
    return aStory()
        .titled("Archiving")
        .workObject("archive_folder", {
            icon: "Folder",
            label: "Archive",
            at: { x: 300, y: 300 },
        })
        .toDocument(FOLDERS_ONLY);
}

interface PastedElement {
    readonly type: string;
    readonly name: string;
}

describe("the clipboard across an import (browser)", () => {
    const diagrams: TestDiagram[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    async function mount(): Promise<TestDiagram> {
        const diagram = await createTestDiagram();
        diagrams.push(diagram);
        return diagram;
    }

    function copy(diagram: TestDiagram, ...ids: string[]): void {
        const registry =
            diagram.services.get<ElementRegistry>("elementRegistry");
        diagram.services
            .get<CopyPaste>("copyPaste")
            .copy(ids.map((id) => registry.get(id) as CanvasElement));
    }

    /** Pastes onto the canvas at a point, as a drop of the paste does. */
    function paste(diagram: TestDiagram): CanvasElement[] | undefined {
        const root = diagram.services
            .get<Canvas>("canvas")
            .getRootElement() as CanvasElement;
        return diagram.services.get<CopyPaste>("copyPaste").paste({
            element: root,
            point: { x: 600, y: 450 },
        } as never) as CanvasElement[] | undefined;
    }

    /** The elements the export holds beyond those of the imported story. */
    function pastedElements(
        diagram: TestDiagram,
        imported: DomainStoryDocument,
    ): PastedElement[] {
        const importedIds = new Set(
            (imported.domainStory.businessObjects as { id: string }[]).map(
                ({ id }) => id,
            ),
        );
        return (
            diagram.client.export().domainStory.businessObjects as {
                id: string;
                type: string;
                name?: string;
            }[]
        )
            .filter(({ id }) => !importedIds.has(id))
            .map(({ type, name }) => ({ type, name: name ?? "" }))
            .sort((a, b) => a.type.localeCompare(b.type));
    }

    /** The refusal comes from the copied icons, not from an empty clipboard. */
    function holdsACopy(diagram: TestDiagram): boolean {
        return !diagram.services.get<Clipboard>("clipboard").isEmpty();
    }

    function canUndo(diagram: TestDiagram): boolean {
        return diagram.services.get<CommandStack>("commandStack").canUndo();
    }

    describe("an import of the same story", () => {
        it("keeps what was copied, and a paste draws it into the imported story", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");

            diagram.client.import(invoiceStory());
            paste(diagram);

            expect(pastedElements(diagram, invoiceStory())).toEqual([
                { type: "domainStory:actorPerson", name: "Clerk" },
            ]);
        });

        it("keeps an activity between copied elements, with its ends", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk", "first_invoice", "first_files");

            diagram.client.import(invoiceStory());
            paste(diagram);

            expect(pastedElements(diagram, invoiceStory())).toEqual([
                { type: "domainStory:activity", name: "files" },
                { type: "domainStory:actorPerson", name: "Clerk" },
                { type: "domainStory:workObjectDocument", name: "Invoice" },
            ]);
        });

        it("lets undo take back exactly the paste, down to the imported story", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");
            diagram.client.import(invoiceStory());
            const imported = diagram.client.export();
            paste(diagram);

            diagram.services.get<CommandStack>("commandStack").undo();

            expect(diagram.client.export()).toEqual(imported);
            expect(canUndo(diagram)).toBe(false);
        });
    });

    describe("an import of another story", () => {
        it("pastes into it when its icon set draws the copied icons", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");

            diagram.client.import(invoiceStory("second"));
            paste(diagram);

            expect(pastedElements(diagram, invoiceStory("second"))).toEqual([
                { type: "domainStory:actorPerson", name: "Clerk" },
            ]);
        });

        it("refuses a paste whose copied actor's icon the imported story has no artwork for, and changes nothing", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk", "first_invoice", "first_files");
            diagram.client.import(archiveStory());

            await diagram.events.none("story.changed", () => {
                expect(paste(diagram)).toBeUndefined();
            });

            expect(diagram.client.export()).toEqual(archiveStory());
            expect(canUndo(diagram)).toBe(false);
            expect(holdsACopy(diagram)).toBe(true);
        });

        it("refuses a paste by key without starting to place anything", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");
            diagram.client.import(archiveStory());
            const svg = diagram.container.querySelector<SVGSVGElement>(
                ".djs-container > svg",
            )!;
            svg.focus();

            svg.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "v",
                    code: "KeyV",
                    bubbles: true,
                    cancelable: true,
                    ...primaryModifier(),
                }),
            );

            expect(
                diagram.services.get<Dragging>("dragging").context(),
            ).toBeFalsy();
            expect(diagram.client.export()).toEqual(archiveStory());
            expect(holdsACopy(diagram)).toBe(true);
        });

        it("pastes once the host registers artwork for the copied icon", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");
            diagram.client.import(archiveStory());
            paste(diagram);

            diagram.client.addIcon("actor", "Person", PERSON);
            paste(diagram);

            expect(pastedElements(diagram, archiveStory())).toEqual([
                { type: "domainStory:actorPerson", name: "Clerk" },
            ]);
        });

        it("pastes an actor that was drawn without artwork as it was copied", async () => {
            const withoutArtwork = aStory()
                .actor("boss", { icon: "Boss", label: "Boss" })
                .toDocument(PERSON_AND_DOCUMENT);
            const diagram = await mount();
            diagram.client.import(withoutArtwork);
            copy(diagram, "boss");

            diagram.client.import(archiveStory());
            paste(diagram);

            expect(pastedElements(diagram, archiveStory())).toEqual([
                { type: "domainStory:actorBoss", name: "Boss" },
            ]);
        });
    });

    describe("an import that replaces the editor session", () => {
        it("keeps what was copied, when the import is requested while a command runs", async () => {
            const diagram = await mount();
            diagram.client.import(invoiceStory());
            copy(diagram, "first_clerk");
            const previousCanvas = diagram.container.querySelector(
                ".djs-container > svg",
            );
            const commandStack =
                diagram.services.get<CommandStack>("commandStack");
            commandStack.register("test.importInside", {
                execute: () => {
                    diagram.client.import(invoiceStory("second"));
                    return [];
                },
                revert: () => [],
            } as never);

            commandStack.execute("test.importInside", {});
            paste(diagram);

            expect(
                diagram.container.querySelector(".djs-container > svg"),
            ).not.toBe(previousCanvas);
            expect(pastedElements(diagram, invoiceStory("second"))).toEqual([
                { type: "domainStory:actorPerson", name: "Clerk" },
            ]);
        });
    });
});
