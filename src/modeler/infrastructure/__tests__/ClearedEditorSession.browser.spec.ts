import { afterEach, describe, expect, it } from "vitest";
import type { ModuleDeclaration } from "didi";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type { Connection, Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../__tests__/helpers/createTestModeler";
import { aStory } from "../../../__tests__/builders/aStory";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../story/domain/elementTypes";
import { prepareStoryDocument } from "../../../story/domain/storyDocumentPreparation";
import type { DomainStoryImportService } from "../../../story/service";
import type {
    IconDictionaryService,
    IconSetImportExportService,
} from "../../../iconSet/service";
import type { IconStyleSheetConfig } from "../../../iconSet/infrastructure/IconCssInjector";
import { ELEMENT_ID_RANDOM_INDEX } from "../id-factory/DomainStoryIdFactory";

/**
 * An import applied in place (ADR ARC-8) reuses one editor session: it
 * clears the canvas, restores the host's icon registrations and draws the
 * next story document. Afterwards the session must behave exactly as a fresh
 * client that imported only that story document, apart from what the user
 * copied, which outlives an import (ADR ICO-7). Today's imports swap the
 * session instead, so these specs drive `diagram.clear()` themselves.
 *
 * Browser tier (ADR TST-2): drawing a story document runs `canvas.addShape`
 * and `canvas.addConnection`.
 */

const BOSS_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h22v22H1z"/></svg>';
const CLERK_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';

/** Every draw is index 0, so every new shape id is `shape_a00000000000`. */
const ALWAYS_INDEX_ZERO: ModuleDeclaration = {
    [ELEMENT_ID_RANDOM_INDEX]: ["value", () => 0],
};

/** The first id drawn is `shape_a00000000000`, the second `shape_b11111111111`. */
const ONE_INDEX_PER_ID: ModuleDeclaration = {
    [ELEMENT_ID_RANDOM_INDEX]: [
        "factory",
        () => {
            let draws = 0;
            return (bound: number) => Math.floor(draws++ / 12) % bound;
        },
    ],
};

describe("an editor session cleared for the next story document (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    function boot(additionalModules: ModuleDeclaration[] = []): TestModeler {
        modeler = createTestModeler({ additionalModules });
        return modeler;
    }

    /** Draws a story document into the session, as the import does. */
    function draw(booted: TestModeler, document: DomainStoryDocument): void {
        const icons = booted.get<IconSetImportExportService>(
            "domainStoryIconSetImportExportService",
        );
        booted
            .get<DomainStoryImportService>("domainStoryImportService")
            .materialize(
                prepareStoryDocument(document, (documentIconSet) =>
                    icons.resolvableIconNames(documentIconSet),
                ),
            );
    }

    function iconsOf(booted: TestModeler): IconDictionaryService {
        return booted.get<IconDictionaryService>(
            "domainStoryIconDictionaryService",
        );
    }

    /** The steps an import in place takes after its rehearsal succeeded. */
    function importInPlace(
        booted: TestModeler,
        document: DomainStoryDocument,
    ): void {
        const registrations = iconsOf(booted).hostRegistrations();
        booted.diagram.clear();
        iconsOf(booted).restoreHostRegistrations(registrations);
        draw(booted, document);
    }

    function activity(booted: TestModeler, id: string): Connection {
        return booted.elementRegistry.get(id) as Connection;
    }

    function editActivity(
        booted: TestModeler,
        id: string,
        edit: { number: number; allowsParallelActivities: boolean },
    ): void {
        const element = activity(booted, id);
        booted.commandStack.execute("activity.changed", {
            businessObject: element.businessObject,
            element,
            newLabel: element.businessObject.name,
            newNumber: edit.number,
            newMultipleNumberAllowed: edit.allowsParallelActivities,
        });
    }

    function createActor(booted: TestModeler): Shape {
        return booted.modeling.createShape(
            booted.elementFactory.createShape({
                type: `${ElementType.ACTOR}${TEST_ICON_NAMES.person}`,
            } as Partial<Shape>),
            { x: 600, y: 400 },
            // A cleared canvas makes a new root; the harness keeps the first.
            booted.canvas.getRootElement() as Shape,
        );
    }

    function iconClassesInStyleSheet(booted: TestModeler): string[] {
        const { styleElement } = booted.get<IconStyleSheetConfig>(
            "config.domainStoryIconStyleSheet",
        );
        return Array.from(
            styleElement?.textContent?.matchAll(
                /\.(egon-icon-[\w-]+)::before/g,
            ) ?? [],
            (match) => match[1],
        ).sort();
    }

    describe("sequence numbers", () => {
        /** One actor and three work objects, its activities numbered 1 to 3. */
        function threeSentences(prefix: string): DomainStoryDocument {
            return aStory()
                .actor(`${prefix}_actor`)
                .workObject(`${prefix}_first`)
                .workObject(`${prefix}_second`)
                .workObject(`${prefix}_third`)
                .activity(`${prefix}_actor`, `${prefix}_first`, {
                    id: `${prefix}_activity_1`,
                    number: 1,
                })
                .activity(`${prefix}_actor`, `${prefix}_second`, {
                    id: `${prefix}_activity_2`,
                    number: 2,
                })
                .activity(`${prefix}_actor`, `${prefix}_third`, {
                    id: `${prefix}_activity_3`,
                    number: 3,
                })
                .toDocument({ actors: TEST_ICON_SET.actors });
        }

        /**
         * Story A lets activity 2 share sequence number 1, then story B moves
         * its activity 3 to sequence number 1 alone. The sequence numbers the
         * cascade assigns depend only on the activities of the story being
         * edited, so nothing story A allowed may carry over; this pins that
         * the cleared session renumbers as a fresh client does.
         */
        function shareInAThenRenumberB(): TestModeler {
            const booted = boot();
            draw(booted, threeSentences("a"));
            editActivity(booted, "a_activity_2", {
                number: 1,
                allowsParallelActivities: true,
            });

            importInPlace(booted, threeSentences("b"));
            editActivity(booted, "b_activity_3", {
                number: 1,
                allowsParallelActivities: false,
            });
            return booted;
        }

        it("renumbers the next story as a fresh client does", () => {
            const booted = shareInAThenRenumberB();

            // Worked example on a fresh client: 3 takes number 1, the cascade
            // moves 1 → 2 and 2 → 3.
            expect(
                ["b_activity_3", "b_activity_1", "b_activity_2"].map(
                    (id) => activity(booted, id).businessObject.number,
                ),
            ).toEqual([1, 2, 3]);
        });
    });

    describe("new element ids", () => {
        it("may hand out an id again that only the previous story used", () => {
            const booted = boot([ALWAYS_INDEX_ZERO]);
            draw(
                booted,
                aStory()
                    .actor("shape_a00000000000")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );

            importInPlace(
                booted,
                aStory()
                    .actor("shape_1")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );

            expect(createActor(booted).id).toBe("shape_a00000000000");
        });

        it("draws again when the new id is used in the next story", () => {
            const booted = boot([ONE_INDEX_PER_ID]);
            draw(
                booted,
                aStory()
                    .actor("shape_1")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );

            importInPlace(
                booted,
                aStory()
                    .actor("shape_a00000000000")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );

            expect(createActor(booted).id).toBe("shape_b11111111111");
        });
    });

    describe("icon stylesheet (ADR ICO-7)", () => {
        const storyWithBoss = aStory()
            .actor("boss", { icon: "Boss" })
            .toDocument({ name: "story A", actors: { Boss: BOSS_ICON } });

        it("drops the artwork the previous story document brought when the host's registrations are restored", () => {
            const booted = boot();
            draw(booted, storyWithBoss);
            const registrations = iconsOf(booted).hostRegistrations();

            booted.diagram.clear();
            iconsOf(booted).restoreHostRegistrations(registrations);

            expect(
                iconsOf(booted).getFullDictionary().keysArray().sort(),
            ).toEqual(["Document", "Folder", "Group", "Person"]);
            expect(iconClassesInStyleSheet(booted)).toEqual([
                "egon-icon-Document",
                "egon-icon-Folder",
                "egon-icon-Group",
                "egon-icon-Person",
            ]);
        });

        it("shows the host's artwork and the next story document's own, as a fresh client does", () => {
            const booted = boot();
            draw(booted, storyWithBoss);

            importInPlace(
                booted,
                aStory()
                    .actor("clerk", { icon: "Clerk" })
                    .toDocument({
                        name: "story B",
                        actors: { Clerk: CLERK_ICON },
                    }),
            );

            expect(iconClassesInStyleSheet(booted)).toEqual([
                "egon-icon-Clerk",
                "egon-icon-Document",
                "egon-icon-Folder",
                "egon-icon-Group",
                "egon-icon-Person",
            ]);
        });
    });

    describe("clipboard", () => {
        it("keeps what was copied from the previous story, and the canvas holds only the next story", () => {
            const booted = boot();
            draw(
                booted,
                aStory()
                    .actor("actor")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );
            booted
                .get<CopyPaste>("copyPaste")
                .copy([booted.elementRegistry.get("actor")!]);

            importInPlace(
                booted,
                aStory()
                    .actor("other")
                    .toDocument({ actors: TEST_ICON_SET.actors }),
            );

            expect(booted.get<Clipboard>("clipboard").isEmpty()).toBe(false);
            expect(
                booted.elementRegistry
                    .getAll()
                    .filter(
                        (element) => element !== booted.canvas.getRootElement(),
                    )
                    .map(({ id }) => id),
            ).toEqual(["other"]);
        });
    });
});
