import { describe, expect, it } from "vitest";
import Canvas from "diagram-js/lib/core/Canvas";
import ElementFactory from "diagram-js/lib/core/ElementFactory";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import EventBus from "diagram-js/lib/core/EventBus";
import type {
    Connection,
    Label,
    Root,
    Shape,
} from "diagram-js/lib/model/Types";
import { DomainStoryImportService } from "../DomainStoryImportService";
import { ElementTypes } from "../../domain/elementTypes";
import { Dictionary } from "../../domain/dictionary";
import { IconDictionaryService } from "../../../iconSet/service/IconDictionaryService";
import { IconSetImportExportService } from "../../../iconSet/service/IconSetImportExportService";
import type { IconStyleSheetPort } from "../../../iconSet/domain/ports/IconStyleSheetPort";
import { DomainStoryPropertiesService } from "../../../modeler/service/DomainStoryPropertiesService";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";

// Import never renders, so CSS injection is irrelevant here.
const noopStyleSheet: IconStyleSheetPort = {
    addIconStyle() {},
    clearIconStyles() {},
};

/**
 * Recording fakes for the diagram-js primitives import touches. Import only
 * adds elements, so order, version gating and events are observable from the
 * calls; a browser test could only infer them from the final registry, hence
 * the fast tier (ADR TST-1).
 */
function makeHarness() {
    const added: {
        kind: "shape" | "connection";
        id: string;
        parent?: string;
    }[] = [];
    const fired: { event: string; payload: unknown }[] = [];
    const created: { kind: string; attrs: any }[] = [];
    const byId = new Map<string, any>();
    const bannerCalls: string[] = [];
    let bannerShown = false;

    const elementFactory = {
        create(kind: string, attrs: any) {
            // By value: import later writes the parent id onto the business
            // object, but it must not have been a factory attribute.
            created.push({
                kind,
                attrs: {
                    ...attrs,
                    businessObject: { ...attrs.businessObject },
                },
            });
            // A distinct object: the service re-reads `.type` and `.id` off the
            // created shape.
            const element = { ...attrs };
            byId.set(element.id, element);
            return element;
        },
    } as unknown as ElementFactory<Connection, Label, Root, Shape>;

    const canvas = {
        addShape(shape: any, parent?: any) {
            added.push({ kind: "shape", id: shape.id, parent: parent?.id });
            return shape;
        },
        addConnection(connection: any) {
            added.push({ kind: "connection", id: connection.id });
            return connection;
        },
    } as unknown as Canvas;

    const elementRegistry = {
        get: (id: string) => byId.get(id),
    } as unknown as ElementRegistry;

    const eventBus = {
        fire(event: string, payload: unknown) {
            fired.push({ event, payload });
        },
    } as unknown as EventBus;

    const iconDictionaryService = new IconDictionaryService(
        noopStyleSheet,
        passThroughIconSanitizer,
    );
    const iconSetService = new IconSetImportExportService(
        iconDictionaryService,
    );
    const propertiesService = new DomainStoryPropertiesService();

    // Argument order must track DomainStoryImportService.$inject.
    const service = new DomainStoryImportService(
        eventBus,
        canvas,
        elementRegistry,
        elementFactory,
        iconSetService,
        propertiesService,
        {
            show: (version: string) => {
                bannerShown = true;
                bannerCalls.push(version);
            },
            hide: () => {
                bannerShown = false;
            },
        },
    );

    return {
        service,
        added,
        fired,
        created,
        byId,
        bannerCalls,
        bannerShown: () => bannerShown,
        propertiesService,
        iconDictionaryService,
        /** `"shape:id"` / `"connection:id"` in the order the canvas saw them. */
        addedSignature: () => added.map((call) => `${call.kind}:${call.id}`),
    };
}

const ICON_SET = {
    name: "default",
    actors: { Person: "<svg/>", Group: "<svg/>" },
    workObjects: { Document: "<svg/>", Call: "<svg/>" },
};

/** Prepares and draws a story document, as an import into a cleared session does. */
function importStory(service: DomainStoryImportService, story: unknown): void {
    service.materialize(service.prepare(story));
}

/** Serializes a v4 export file; `story` overrides the `domainStory` fields. */
function storyFile(businessObjects: any[], story: Record<string, any> = {}) {
    return JSON.stringify({
        iconSet: ICON_SET,
        domainStory: {
            businessObjects,
            version: "4.0.0",
            title: "",
            description: "",
            ...story,
        },
    });
}

const actor = (id: string, extra: Record<string, any> = {}) => ({
    id,
    type: `${ElementTypes.ACTOR}Person`,
    name: id,
    x: 0,
    y: 0,
    ...extra,
});

const workObject = (id: string, extra: Record<string, any> = {}) => ({
    id,
    type: `${ElementTypes.WORKOBJECT}Document`,
    name: id,
    x: 0,
    y: 0,
    ...extra,
});

const group = (id: string, extra: Record<string, any> = {}) => ({
    id,
    type: ElementTypes.GROUP,
    name: id,
    x: 0,
    y: 0,
    width: 300,
    height: 200,
    ...extra,
});

const activity = (id: string, source: string, target: string) => ({
    id,
    type: ElementTypes.ACTIVITY,
    name: id,
    source,
    target,
    number: 1,
    waypoints: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
    ],
});

describe("DomainStoryImportService icon-name preparation", () => {
    it("uses incoming dictionary keys while preserving exact names and caller data", () => {
        const harness = makeHarness();
        const document = JSON.parse(
            storyFile([
                actor("shape_exact", {
                    type: `${ElementTypes.ACTOR}My Icon`,
                }),
                workObject("shape_legacy", {
                    type: `${ElementTypes.WORKOBJECT}Case File.v2`,
                }),
            ]),
        );
        document.iconSet.actors = {
            "My Icon": "<svg data-icon='exact'/>",
            "My-Icon": "<svg data-icon='hyphenated'/>",
        };
        document.iconSet.workObjects = {
            "Case-File.v2": "<svg data-icon='legacy'/>",
        };
        const snapshot = structuredClone(document);
        const selectedBefore = {
            actors: harness.iconDictionaryService
                .getActorsDictionary()
                .toRecord(),
            workObjects: harness.iconDictionaryService
                .getWorkObjectsDictionary()
                .toRecord(),
        };

        const prepared = harness.service.prepare(document);
        const types = Object.fromEntries(
            prepared.shapes.map((shape) => [shape.id, shape.type]),
        );

        expect(types).toEqual({
            shape_exact: `${ElementTypes.ACTOR}My Icon`,
            shape_legacy: `${ElementTypes.WORKOBJECT}Case-File.v2`,
        });
        expect(document).toEqual(snapshot);
        expect(
            harness.iconDictionaryService.getActorsDictionary().toRecord(),
        ).toEqual(selectedBefore.actors);
        expect(
            harness.iconDictionaryService.getWorkObjectsDictionary().toRecord(),
        ).toEqual(selectedBefore.workObjects);
    });

    it("uses retained custom-icon names without changing the active pool", () => {
        const harness = makeHarness();
        harness.iconDictionaryService.upsertIconForType(
            ElementTypes.ACTOR,
            "Retained-Icon",
            "<svg data-icon='retained'/>",
        );
        const poolBefore = harness.iconDictionaryService
            .getFullDictionary()
            .toRecord();
        const document = JSON.parse(
            storyFile([
                actor("shape_retained", {
                    type: `${ElementTypes.ACTOR}Retained Icon`,
                }),
            ]),
        );
        document.iconSet = {
            name: "empty incoming set",
            actors: {},
            workObjects: {},
        };

        const prepared = harness.service.prepare(document);

        expect(prepared.shapes[0].type).toBe(
            `${ElementTypes.ACTOR}Retained-Icon`,
        );
        expect(
            harness.iconDictionaryService.getFullDictionary().toRecord(),
        ).toEqual(poolBefore);
        expect(document.domainStory.businessObjects[0].type).toBe(
            `${ElementTypes.ACTOR}Retained Icon`,
        );
    });

    it("does not repair a spaced icon name to an icon only an earlier story document brought (ADR ICO-7)", () => {
        const harness = makeHarness();
        harness.service.materialize(
            harness.service.prepare({
                ...JSON.parse(storyFile([])),
                iconSet: {
                    name: "story A",
                    actors: { "Big-Boss": "<svg data-icon='boss'/>" },
                    workObjects: {},
                },
            }),
        );
        const document = JSON.parse(
            storyFile([
                actor("shape_boss", {
                    type: `${ElementTypes.ACTOR}Big Boss`,
                }),
            ]),
        );

        const prepared = harness.service.prepare(document);

        expect(prepared.shapes[0].type).toBe(`${ElementTypes.ACTOR}Big Boss`);
    });
});

describe("DomainStoryImportService icon set of the story document (ADR ICO-7)", () => {
    const legacyStory = () => [
        actor("shape_person"),
        { info: "no icon set" },
        { version: "1.5.0" },
    ];

    it("selects the icon set the host chose last for a story document without one", () => {
        const harness = makeHarness();
        new IconSetImportExportService(
            harness.iconDictionaryService,
        ).loadConfiguration(
            new IconSetImportExportService(
                harness.iconDictionaryService,
            ).createIconSetConfiguration({
                name: "host",
                actors: { Person: "<svg data-icon='person'/>" },
                workObjects: {},
            }),
        );
        harness.iconDictionaryService.importDocumentIconSet({
            name: "story A",
            actors: new Dictionary<string>(),
            workObjects: new Dictionary<string>(),
        });

        harness.service.materialize(harness.service.prepare(legacyStory()));

        expect(harness.iconDictionaryService.getIconSetName()).toBe("host");
        expect(
            harness.iconDictionaryService.getActorsDictionary().toRecord(),
        ).toEqual({ Person: "<svg data-icon='person'/>" });
        const configChanged = harness.fired.find(
            ({ event }) => event === "dst.config.changed",
        )?.payload as { iconSet: { name: string } };
        expect(configChanged.iconSet.name).toBe("host");
    });

    it("selects an empty icon set for a story document without one when the host chose none", () => {
        const harness = makeHarness();

        harness.service.materialize(harness.service.prepare(legacyStory()));

        expect(harness.iconDictionaryService.getIconSetName()).toBe("");
        expect(
            harness.iconDictionaryService.getActorsDictionary().toRecord(),
        ).toEqual({});
    });
});

describe("DomainStoryImportService insertion order", () => {
    // Deliberately shuffled input: a service that simply iterated the document
    // would emit activity → actor → group → workObject and fail here.
    it("adds the group first, then the remaining shapes, then the connections", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                activity("connection_1", "shape_actor", "shape_work"),
                actor("shape_actor"),
                group("shape_group"),
                workObject("shape_work"),
            ]),
        );

        expect(harness.addedSignature()).toEqual([
            "shape:shape_group",
            "shape:shape_actor",
            "shape:shape_work",
            "connection:connection_1",
        ]);
    });

    it("parents a group child onto the group shape without a parentIndex", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                group("shape_group"),
                actor("shape_actor", { parent: "shape_group" }),
            ]),
        );

        expect(harness.added).toEqual([
            { kind: "shape", id: "shape_group", parent: undefined },
            { kind: "shape", id: "shape_actor", parent: "shape_group" },
        ]);
        expect(harness.byId.get("shape_actor").businessObject.parent).toBe(
            "shape_group",
        );
    });

    it("loads nested groups before their parents' children, even when input puts children first", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                group("shape_inner", { parent: "shape_outer" }),
                actor("shape_actor", { parent: "shape_inner" }),
                group("shape_outer"),
                workObject("shape_work", { parent: "shape_outer" }),
                {
                    id: "shape_note",
                    type: ElementTypes.TEXTANNOTATION,
                    text: "note",
                    x: 0,
                    y: 0,
                    parent: "shape_inner",
                },
            ]),
        );

        expect(harness.added).toEqual([
            { kind: "shape", id: "shape_outer", parent: undefined },
            { kind: "shape", id: "shape_inner", parent: "shape_outer" },
            { kind: "shape", id: "shape_actor", parent: "shape_inner" },
            { kind: "shape", id: "shape_work", parent: "shape_outer" },
            { kind: "shape", id: "shape_note", parent: "shape_inner" },
        ]);
        expect(harness.byId.get("shape_inner").businessObject.parent).toBe(
            "shape_outer",
        );
        expect(harness.byId.get("shape_actor").businessObject.parent).toBe(
            "shape_inner",
        );
        expect(harness.byId.get("shape_work").businessObject.parent).toBe(
            "shape_outer",
        );
        expect(harness.byId.get("shape_note").businessObject.parent).toBe(
            "shape_inner",
        );
    });

    it("resolves connection endpoints through the element registry", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                actor("shape_actor"),
                workObject("shape_work"),
                activity("connection_1", "shape_actor", "shape_work"),
            ]),
        );

        const connection = harness.created.find(
            (call) => call.kind === "connection",
        )!;
        expect(connection.attrs.source.id).toBe("shape_actor");
        expect(connection.attrs.target.id).toBe("shape_work");
    });
});

describe("DomainStoryImportService version gating", () => {
    const LEGACY_WORK_OBJECTS = [
        workObject("shape_bare", { type: ElementTypes.WORKOBJECT }),
        workObject("shape_bubble", {
            type: `${ElementTypes.WORKOBJECT}Bubble`,
        }),
    ];

    it.each([
        { version: "0.4.0", repaired: true },
        { version: "0.5.0", repaired: true },
        { version: "0.5.1", repaired: true },
        { version: "1.0.0", repaired: false },
        { version: "2.2.0", repaired: false },
        { version: "4.0.0", repaired: false },
        { version: "?", repaired: true },
        { version: "v1.0.0", repaired: false },
    ])(
        "version $version renames legacy work objects: $repaired",
        ({ version, repaired }) => {
            const harness = makeHarness();

            importStory(
                harness.service,
                storyFile(structuredClone(LEGACY_WORK_OBJECTS), { version }),
            );

            const types = harness.created.map((call) => call.attrs.type);
            expect(types).toEqual(
                repaired
                    ? [
                          `${ElementTypes.WORKOBJECT}Document`,
                          `${ElementTypes.WORKOBJECT}Conversation`,
                      ]
                    : [
                          ElementTypes.WORKOBJECT,
                          `${ElementTypes.WORKOBJECT}Bubble`,
                      ],
            );
            // Always the raw string, "?" included, so the user sees what the
            // file declared.
            expect(harness.bannerCalls).toEqual([version]);
        },
    );
});

describe("DomainStoryImportService canvas lifecycle", () => {
    it("materializes without destructively clearing its session", () => {
        const harness = makeHarness();

        importStory(harness.service, storyFile([actor("shape_actor")]));

        expect(
            harness.fired.some((call) => call.event === "diagram.clear"),
        ).toBe(false);
        expect(harness.added).toHaveLength(1);
    });

    // The contract ADR DOC-1 promises: parsing happens first, so a host handing
    // over a wrong file cannot wipe the user's current diagram.
    it.each([
        { what: "an unrecognized payload", story: '{"foo":1}' },
        { what: "a non-story array", story: '"not a story"' },
        { what: "invalid JSON", story: "{" },
    ])("throws on $what before firing editor events", ({ story }) => {
        const harness = makeHarness();

        expect(() => importStory(harness.service, story)).toThrow();
        expect(harness.fired).toEqual([]);
        expect(harness.added).toEqual([]);
    });

    it("restores valid parent ids after factory creation, omits children, and stores metadata", () => {
        const harness = makeHarness();
        const scope = {
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        };

        importStory(
            harness.service,
            storyFile(
                [
                    group("shape_group", { children: ["shape_actor"] }),
                    actor("shape_actor", { parent: "shape_group" }),
                ],
                {
                    title: "T",
                    description: "D",
                    scope,
                    version: "4.0.0",
                },
            ),
        );

        for (const call of harness.created) {
            expect("parent" in call.attrs).toBe(false);
            expect("children" in call.attrs).toBe(false);
            expect("parent" in call.attrs.businessObject).toBe(false);
            expect("children" in call.attrs.businessObject).toBe(false);
        }
        expect(harness.byId.get("shape_actor").businessObject.parent).toBe(
            "shape_group",
        );
        expect(harness.byId.get("shape_group").businessObject.children).toBe(
            undefined,
        );
        expect(harness.propertiesService.getTitle()).toBe("T");
        expect(harness.propertiesService.getDescription()).toBe("D");
        expect(harness.propertiesService.getScope()).toEqual(scope);
        expect(harness.propertiesService.getVersion()).toBe("4.0.0");
    });
});

describe("DomainStoryImportService restoring the imported version (ADR ARC-8)", () => {
    it("shows the restored version on the banner and stores it with the story's metadata", () => {
        const harness = makeHarness();
        importStory(harness.service, storyFile([actor("shape_actor")]));

        harness.service.restoreImportedVersion("3.0.0");

        expect(harness.bannerCalls).toEqual(["4.0.0", "3.0.0"]);
        expect(harness.bannerShown()).toBe(true);
        expect(harness.propertiesService.getVersion()).toBe("3.0.0");
    });

    it("hides the banner again when the session had imported no story document", () => {
        const harness = makeHarness();
        importStory(harness.service, storyFile([actor("shape_actor")]));

        harness.service.restoreImportedVersion("");

        expect(harness.bannerShown()).toBe(false);
        expect(harness.propertiesService.getVersion()).toBe("");
    });
});

describe("DomainStoryImportService invalid group membership", () => {
    it("keeps ungrouped shapes at the root and clears missing or non-group parent references", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                actor("shape_plain"),
                actor("shape_missing", { parent: "shape_gone" }),
                actor("shape_non_group", { parent: "shape_plain" }),
            ]),
        );

        expect(harness.added).toEqual([
            { kind: "shape", id: "shape_plain", parent: undefined },
            { kind: "shape", id: "shape_missing", parent: undefined },
            { kind: "shape", id: "shape_non_group", parent: undefined },
        ]);
        for (const id of ["shape_plain", "shape_missing", "shape_non_group"]) {
            expect(harness.byId.get(id).businessObject.parent).toBeUndefined();
        }
    });

    it("adds cyclic groups at the root with their unresolved parent ids cleared", () => {
        const harness = makeHarness();

        importStory(
            harness.service,
            storyFile([
                group("shape_first", { parent: "shape_second" }),
                group("shape_second", { parent: "shape_first" }),
                actor("shape_child", { parent: "shape_first" }),
            ]),
        );

        expect(harness.added).toEqual([
            { kind: "shape", id: "shape_first", parent: undefined },
            { kind: "shape", id: "shape_second", parent: undefined },
            { kind: "shape", id: "shape_child", parent: "shape_first" },
        ]);
        expect(
            harness.byId.get("shape_first").businessObject.parent,
        ).toBeUndefined();
        expect(
            harness.byId.get("shape_second").businessObject.parent,
        ).toBeUndefined();
        expect(harness.byId.get("shape_child").businessObject.parent).toBe(
            "shape_first",
        );
    });
});

describe("DomainStoryImportService repair signalling", () => {
    const DANGLING = () =>
        storyFile([
            actor("shape_actor"),
            activity("connection_1", "shape_actor", "shape_gone"),
            activity("connection_2", "shape_missing", "shape_actor"),
        ]);

    it("hands every dropped connection to the caller in the prepared import", () => {
        const harness = makeHarness();

        const prepared = harness.service.prepare(DANGLING());

        expect(prepared.removedConnections.map((bo) => bo.id)).toEqual([
            "connection_1",
            "connection_2",
        ]);
    });

    it("draws without the dropped connections and leaves announcing the repair to the client", () => {
        const harness = makeHarness();

        importStory(harness.service, DANGLING());

        // Both dangling connections are gone, not only the first.
        expect(harness.addedSignature()).toEqual(["shape:shape_actor"]);
        // The client fires it once, on the session the host listens to.
        expect(
            harness.fired.some((call) => call.event === "dst.import.repaired"),
        ).toBe(false);
    });
});

describe("DomainStoryImportService invalid sequence numbers (ADR DOC-2)", () => {
    const numbered = (id: string, number: number) => ({
        ...activity(id, "shape_actor", "shape_document"),
        number,
    });

    it("repairs a huge or fractional sequence number instead of rejecting the file", () => {
        const harness = makeHarness();

        const prepared = harness.service.prepare(
            storyFile([
                actor("shape_actor"),
                workObject("shape_document"),
                numbered("connection_1", 1),
                numbered("connection_2", 4294967294),
                numbered("connection_3", 2.5),
            ]),
        );

        expect(
            prepared.connections.map(
                (connection) =>
                    (connection.businessObject as { number?: number }).number,
            ),
        ).toEqual([1, 2, 3]);
        expect(prepared.removedConnections).toEqual([]);
    });
});

describe("DomainStoryImportService repeated imports", () => {
    // The second story names a `parent` group it does not contain; the shape
    // must land at top level, not on a group left from the first import.
    it("never parents onto a group destroyed by a previous import", () => {
        const withGroup = storyFile([
            group("shape_group"),
            actor("shape_actor", { parent: "shape_group" }),
        ]);
        const danglingParent = storyFile([
            actor("shape_actor", { parent: "shape_group" }),
        ]);

        const reused = makeHarness();
        importStory(reused.service, withGroup);
        reused.added.length = 0;
        importStory(reused.service, danglingParent);

        const fresh = makeHarness();
        importStory(fresh.service, danglingParent);

        expect(reused.added).toEqual([
            { kind: "shape", id: "shape_actor", parent: undefined },
        ]);
        expect(reused.added).toEqual(fresh.added);
    });

    it("re-importing the same document twice yields the same canvas calls", () => {
        const document = () =>
            storyFile([
                group("shape_group"),
                actor("shape_actor", { parent: "shape_group" }),
                workObject("shape_work"),
                activity("connection_1", "shape_actor", "shape_work"),
            ]);

        const reused = makeHarness();
        importStory(reused.service, document());
        const firstRun = [...reused.added];
        reused.added.length = 0;
        importStory(reused.service, document());

        expect(reused.added).toEqual(firstRun);
    });
});
