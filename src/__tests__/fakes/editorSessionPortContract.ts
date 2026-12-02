import { afterEach, describe, expect, it } from "vitest";

import type {
    EditorSessionPort,
    PreparedStory,
} from "../../modeler/domain/ports/EditorSessionPort";
import { Dictionary } from "../../story/domain/dictionary";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { aStory } from "../builders/aStory";

export interface EditorSessionPortUnderTest<
    Session,
    Prepared extends PreparedStory,
> {
    readonly port: EditorSessionPort<Session, Prepared>;
    readonly cleanup: () => void;
}

function artwork(fill: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        `<circle cx="12" cy="12" r="10" fill="${fill}"/>` +
        "</svg>"
    );
}

const OLD_FILL = "#aa0000";
const NEW_FILL = "#00aa00";

function story(personArtwork = artwork(NEW_FILL)): DomainStoryDocument {
    return aStory()
        .titled("contract")
        .actor("actor_alice", { icon: "Person", label: "Alice" })
        .workObject("work_invoice", {
            icon: "Document",
            label: "Invoice",
            at: { x: 250, y: 0 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .toDocument({
            name: "contract",
            actors: { Person: personArtwork },
            workObjects: { Document: artwork("#0000aa") },
        });
}

function withDanglingActivity(document: DomainStoryDocument) {
    return {
        ...document,
        domainStory: {
            ...document.domainStory,
            businessObjects: [
                ...document.domainStory.businessObjects,
                {
                    id: "activity_dangling",
                    type: "domainStory:activity",
                    source: "actor_alice",
                    target: "work_missing",
                },
            ],
        },
    };
}

function catalogOf(names: Record<string, string>): Dictionary<string> {
    const catalog = new Dictionary<string>();
    Object.entries(names).forEach(([name, svg]) => catalog.set(name, svg));
    return catalog;
}

/**
 * The rules of ADR ARC-6 that `ImportTransaction` and `VisualExportService`
 * rely on, run against the in-memory fake and against the diagram-js
 * sessions, so the fake cannot drift from the real port (ADR TST-5). Each
 * case observes sessions only through the port.
 */
export function describeEditorSessionPortContract<
    Session,
    Prepared extends PreparedStory,
>(
    name: string,
    start: () => EditorSessionPortUnderTest<Session, Prepared>,
): void {
    describe(`${name} as an EditorSessionPort`, () => {
        let underTest: EditorSessionPortUnderTest<Session, Prepared>;
        const begin = () => {
            underTest = start();
            return underTest.port;
        };
        const idsShownBy = (port: typeof underTest.port, session: Session) =>
            port
                .exporter(session)
                .createDocument()
                .domainStory.businessObjects.map(
                    (record) => (record as { id: string }).id,
                )
                .sort();

        afterEach(() => underTest?.cleanup());

        it("prepares without changing the session and drops a dangling activity as a lossy repair", () => {
            const port = begin();
            const live = port.active();

            const prepared = port
                .importer(live)
                .prepare(withDanglingActivity(story()));

            expect(
                prepared.removedConnections.map((removed) => removed.id),
            ).toEqual(["activity_dangling"]);
            expect(idsShownBy(port, live)).toEqual([]);
        });

        it("draws a prepared story into a candidate, which then exports it", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);

            importer.materialize(importer.prepare(story()));

            expect(idsShownBy(port, candidate)).toEqual([
                "activity_writes",
                "actor_alice",
                "work_invoice",
            ]);
            expect(
                port.exporter(candidate).createDocument().domainStory.title,
            ).toBe("contract");
            expect(idsShownBy(port, port.active())).toEqual([]);
            port.dispose(candidate);
        });

        it("adds the drawn document's artwork to the catalog, over artwork of the same name", () => {
            const port = begin();
            const candidate = port.createCandidate();
            port.iconCatalog(candidate).restore(
                catalogOf({ Person: artwork(OLD_FILL) }),
            );
            const importer = port.importer(candidate);

            importer.materialize(importer.prepare(story(artwork(NEW_FILL))));

            const person = port.iconCatalog(candidate).read().get("Person");
            expect(person).toContain(NEW_FILL);
            expect(person).not.toContain(OLD_FILL);
            expect(port.iconCatalog(candidate).read().has("Document")).toBe(
                true,
            );
            port.dispose(candidate);
        });

        it("restores a catalog by adding artwork and replacing the artwork of a known name", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const catalog = port.iconCatalog(candidate);
            catalog.restore(
                catalogOf({
                    Kept: artwork("#123456"),
                    Person: artwork(OLD_FILL),
                }),
            );

            catalog.restore(catalogOf({ Person: artwork(NEW_FILL) }));

            expect(catalog.read().get("Kept")).toContain("#123456");
            expect(catalog.read().get("Person")).toContain(NEW_FILL);
            port.dispose(candidate);
        });

        it("promotes a candidate in one step and returns the session that was active", () => {
            const port = begin();
            const previous = port.active();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);
            importer.materialize(importer.prepare(story()));

            expect(port.promote(candidate)).toBe(previous);
            expect(port.active()).toBe(candidate);
            expect(idsShownBy(port, port.active())).toHaveLength(3);
            port.dispose(previous);
        });
    });
}
