import { afterEach, describe, expect, it } from "vitest";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    importFixture,
    importFixtureText,
    type FixtureName,
} from "../../../__tests__/helpers/importFixture";
import { decodeStoryLikeWps } from "../../../__tests__/helpers/wpsSvgDecoder";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";

/**
 * Every historical Egon.io export shape, imported into a real diagram-js canvas
 * and exported again. The unit specs stop short of the canvas (factory
 * defaults, group parenting, renderer, live registry), and diagram-js measures
 * SVG with `getBBox`, which jsdom returns as zero, so this needs a browser
 * (ADR TST-1).
 *
 * File compatibility with the WPS web app is the core invariant (ADR DOC-1):
 * each row must come back byte-identical except for {@link CANONICALIZED_AWAY}.
 * A red row is a finding, not a reason to loosen an expectation.
 * `egn_cinema_story.egn.json` is covered by `EgonClientBoot.browser.spec.ts`.
 *
 * The eight files above come from egon.io's own test files and share one
 * story. The `egonio_*` rows below were drawn and exported in the egon.io app
 * itself, each for something those eight lack; the fixtures README records
 * how.
 */

/** The ids all eight fixtures share, in the order export emits them. */
const CANONICAL_IDS = [
    "connection_5930",
    "connection_6348",
    "connection_8014",
    "connection_8064",
    "connection_8174",
    "connection_8994",
    "shape_0469",
    "shape_0798",
    "shape_1683",
    "shape_2543",
    "shape_5496",
    "shape_5871",
    "shape_8939",
] as const;

/** The same 13 elements in every fixture — only geometry and names differ. */
const CANONICAL_TYPES: Record<string, string> = {
    connection_5930: "domainStory:activity",
    connection_6348: "domainStory:activity",
    connection_8014: "domainStory:activity",
    connection_8064: "domainStory:activity",
    connection_8174: "domainStory:activity",
    connection_8994: "domainStory:activity",
    shape_0469: "domainStory:workObjectCall",
    shape_0798: "domainStory:workObjectDocument",
    shape_1683: "domainStory:group",
    shape_2543: "domainStory:actorPerson",
    shape_5496: "domainStory:actorPerson",
    shape_5871: "domainStory:workObjectFolder",
    shape_8939: "domainStory:actorGroup",
};

const CANONICAL_ACTOR_ICONS = ["Group", "Person", "System"];
const CANONICAL_WORK_OBJECT_ICONS = [
    "Call",
    "Conversation",
    "Document",
    "Email",
    "Folder",
    "Info",
];

/** The only element carrying persisted dimensions: the group. */
const SIZED_ELEMENT_ID = "shape_1683";

/** Keys import canonicalizes away and export must never re-stamp. */
const CANONICALIZED_AWAY = ["$type", "$descriptor", "di", "children"] as const;

interface MatrixRow {
    file: FixtureName;
    /** The version the file declares — every row still exports as 4.0.0. */
    version: string;
    title: string;
    description: string;
    scope: Record<string, string> | undefined;
}

const MATRIX: readonly MatrixRow[] = [
    ...(
        ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "2.2.0"] as const
    ).map((version) => ({
        // Legacy files smuggle metadata in as an `{info}` trailer; there is no
        // title on disk (upstream derives it from the filename, a host concern).
        file: `dst_export_version_${version.replace(/\./g, "_")}.json` as FixtureName,
        version,
        title: "",
        description: `version ${version}`,
        scope: undefined,
    })),
    {
        file: "egn_export_version_4_0_0.json",
        version: "4.0.0",
        title: "testTitle",
        description: "version 4.0.0 (implement new DomainStory model)",
        scope: {
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        },
    },
];

/**
 * Re-decodes the raw JSON instead of calling `parseEgn`, so a parser bug
 * cannot make the comparison pass vacuously.
 */
function expectedBusinessObjects(fixture: any) {
    let raw = fixture.domainStory ?? fixture.dst;
    if (typeof raw === "string") {
        raw = JSON.parse(raw); // v1.x wrote the story as a JSON string
    }
    const elements = Array.isArray(raw) ? raw : raw.businessObjects;
    return (
        elements
            .filter((element: any) => "type" in element) // drop the {info}/{version} trailer
            .map((element: any) =>
                Object.fromEntries(
                    Object.entries(element).filter(
                        ([key]) => !CANONICALIZED_AWAY.includes(key as never),
                    ),
                ),
            )
            // Export orders by code point (ADR DOC-1); for these ASCII ids that
            // is the order `<` gives.
            .sort((a: any, b: any) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    );
}

/** What must hold for every row. */
function expectCanonical(exported: any, container: HTMLElement) {
    expect(Object.keys(exported)).toEqual(["iconSet", "domainStory"]);
    expect(exported.domainStory.version).toBe("4.0.0");

    expect(exported.iconSet.name).toBe("default");
    expect(Object.keys(exported.iconSet.actors).sort()).toEqual(
        CANONICAL_ACTOR_ICONS,
    );
    expect(Object.keys(exported.iconSet.workObjects).sort()).toEqual(
        CANONICAL_WORK_OBJECT_ICONS,
    );

    const businessObjects = exported.domainStory.businessObjects;
    expect(businessObjects).toHaveLength(CANONICAL_IDS.length);

    const ids = businessObjects.map((bo: any) => bo.id);
    expect(ids).toEqual([...CANONICAL_IDS]);

    const typeById = Object.fromEntries(
        businessObjects.map((bo: any) => [bo.id, bo.type]),
    );
    expect(typeById).toEqual(CANONICAL_TYPES);

    // No dangling connection survived.
    const shapeIds = new Set(
        businessObjects
            .filter((bo: any) => !bo.type.startsWith("domainStory:activity"))
            .map((bo: any) => bo.id),
    );
    for (const connection of businessObjects.filter((bo: any) =>
        bo.type.startsWith("domainStory:activity"),
    )) {
        expect(shapeIds.has(connection.source)).toBe(true);
        expect(shapeIds.has(connection.target)).toBe(true);
    }

    // Group membership persists through `parent`; the inverse `children` is
    // diagram-js-owned and never serialized.
    for (const bo of businessObjects) {
        for (const key of CANONICALIZED_AWAY) {
            expect(bo, `${bo.id} must not carry ${key}`).not.toHaveProperty(
                key,
            );
        }
        // No {info}/{version} trailer object leaked through.
        expect(bo.type).toBeTypeOf("string");
    }

    // The element factory's 75×75 default must stay out of the persisted model.
    expect(
        businessObjects
            .filter(
                (bo: any) => bo.width !== undefined || bo.height !== undefined,
            )
            .map((bo: any) => bo.id),
    ).toEqual([SIZED_ELEMENT_ID]);

    // It really rendered — not merely parsed into the registry.
    expect(
        container.querySelectorAll("[data-element-id]").length,
    ).toBeGreaterThanOrEqual(CANONICAL_IDS.length);
}

describe("format compatibility matrix (browser)", () => {
    let diagram: TestDiagram | undefined;

    // Guarded because a failed boot leaves `diagram` unset.
    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    it.each(MATRIX)(
        "imports $file and exports canonical v4.0.0",
        async ({ file, title, description, scope }) => {
            diagram = await createTestDiagram();
            const fixture = importFixture<any>(file);

            diagram.client.import(fixture as DomainStoryDocument);
            const exported: any = diagram.client.export();

            expectCanonical(exported, diagram.container);

            expect(exported.domainStory.title).toBe(title);
            expect(exported.domainStory.description).toBe(description);
            expect(exported.domainStory.scope).toEqual(scope);

            // Derived from the fixture, never hand-written, so a coordinate
            // typo cannot silently pass.
            expect(exported.domainStory.businessObjects).toEqual(
                expectedBusinessObjects(importFixture<any>(file)),
            );
        },
    );
});

/**
 * The repairs that ADR DOC-1 makes to every egon.io file, so the expected
 * records can be derived from the file: export drops what import
 * canonicalizes away, and an annotation's `number`, which egon.io still
 * writes as a copy of its `height`.
 */
function expectedRecordsOfEgonioFile(document: any) {
    return document.domainStory.businessObjects
        .map((element: any) =>
            Object.fromEntries(
                Object.entries(element).filter(
                    ([key]) =>
                        !CANONICALIZED_AWAY.includes(key as never) &&
                        !(
                            key === "number" &&
                            element.type === "domainStory:textAnnotation"
                        ),
                ),
            ),
        )
        .sort((a: any, b: any) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * What each icon draws. The sanitizer may reorder attributes, collapse
 * whitespace and re-encode SVG artwork (ADR ICO-2), so SVG artwork is
 * compared as its tree of elements and attribute values; any other artwork,
 * such as a PNG data URL, as it stands.
 */
function artworkOfIcons(icons: Record<string, string>) {
    return Object.fromEntries(
        Object.entries(icons).map(([name, artwork]) => [
            name,
            artworkOf(artwork),
        ]),
    );
}

const SVG_BASE64_DATA_URL = "data:image/svg+xml;base64,";

function artworkOf(artwork: string): unknown {
    const markup = artwork.startsWith(SVG_BASE64_DATA_URL)
        ? new TextDecoder().decode(
              Uint8Array.from(
                  atob(artwork.slice(SVG_BASE64_DATA_URL.length)),
                  (character) => character.charCodeAt(0),
              ),
          )
        : artwork;
    if (!markup.trimStart().startsWith("<")) {
        return artwork;
    }
    return svgTreeOf(
        new DOMParser().parseFromString(markup, "image/svg+xml")
            .documentElement,
    );
}

interface SvgTree {
    element: string;
    attributes: Record<string, string>;
    children: SvgTree[];
}

function svgTreeOf(element: Element): SvgTree {
    return {
        element: element.localName,
        attributes: Object.fromEntries(
            Array.from(element.attributes, (attribute) => [
                attribute.name,
                attribute.value.replace(/\s+/g, " ").trim(),
            ]),
        ),
        children: Array.from(element.children, svgTreeOf),
    };
}

function recordLabelled(exported: any, name: string) {
    return exported.domainStory.businessObjects.find(
        (record: any) => record.name === name,
    );
}

function recordsOfType(exported: any, type: string) {
    return exported.domainStory.businessObjects.filter(
        (record: any) => record.type === type,
    );
}

interface EgonioRow {
    name: string;
    /** The story document as a host hands it to `import()`. */
    load: () => unknown;
    /** The `.egn` file the story document came from, or was embedded with. */
    file: FixtureName;
    title: string;
    description: string;
    /** `undefined`: the file has no `scope` field, and the export none either. */
    scope: Record<string, string> | undefined;
    /** What the WPS fixtures lack, asserted on the export. */
    expectFeature: (exported: any) => void;
}

function expectAnnotationsAndNestedGroups(exported: any) {
    const annotations = recordsOfType(exported, "domainStory:textAnnotation");
    expect(annotations.map((record: any) => record.text).sort()).toEqual([
        "Only invoices above the approval limit",
        "Works in shifts",
    ]);
    const annotationLabelled = (text: string) =>
        annotations.find((record: any) => record.text === text).id;
    const links = recordsOfType(exported, "domainStory:connection");
    expect(links.map((link: any) => [link.source, link.target]).sort()).toEqual(
        [
            [
                recordLabelled(exported, "Accounting").id,
                annotationLabelled("Works in shifts"),
            ],
            [
                recordLabelled(exported, "Invoice").id,
                annotationLabelled("Only invoices above the approval limit"),
            ],
        ].sort(),
    );
    const headOffice = recordLabelled(exported, "Head office");
    const accounting = recordLabelled(exported, "Accounting");
    expect(headOffice).not.toHaveProperty("parent");
    expect(accounting.parent).toBe(headOffice.id);
    expect(recordLabelled(exported, "Clerk").parent).toBe(accounting.id);
    expect(recordLabelled(exported, "Invoice").parent).toBe(headOffice.id);
}

function expectParallelActivities(exported: any) {
    const activities = recordsOfType(exported, "domainStory:activity");
    expect(
        activities
            .map((activity: any) => [
                activity.name,
                activity.number,
                activity.multipleNumberAllowed,
            ])
            .sort(),
    ).toEqual([
        ["checks", 1, false],
        ["files", 1, true],
        ["is handed to", null, false],
    ]);
}

function expectUploadedIcons(exported: any) {
    expect(exported.iconSet.actors["robot-custom"]).toMatch(
        /^data:image\/svg\+xml;base64,/,
    );
    // A valid PNG data URL is kept as it was uploaded (ADR ICO-2).
    expect(exported.iconSet.workObjects["stamp-custom"]).toBe(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAAAAADFHGIkAAAAH0lEQVR42mP4jwMwkCXBgAFoI4Fk6wiToHXoUikxAAD93l6wxIrGTAAAAABJRU5ErkJggg==",
    );
    expect(recordLabelled(exported, "Robot").type).toBe(
        "domainStory:actorrobot-custom",
    );
    expect(recordLabelled(exported, "Letter").type).toBe(
        "domainStory:workObjectstamp-custom",
    );
}

const EGONIO_ROWS: readonly EgonioRow[] = [
    {
        name: "egonio_annotations_and_nested_groups.egn",
        load: () => importFixture("egonio_annotations_and_nested_groups.egn"),
        file: "egonio_annotations_and_nested_groups.egn",
        title: "Approving an invoice",
        description: "Annotated and grouped, drawn in egon.io",
        // egon.io writes only the scope fields the user chose.
        scope: { granularity: "kite-level", pointInTime: "as-is" },
        expectFeature: expectAnnotationsAndNestedGroups,
    },
    {
        name: "egonio_parallel_activities_without_scope.egn",
        load: () =>
            importFixture("egonio_parallel_activities_without_scope.egn"),
        file: "egonio_parallel_activities_without_scope.egn",
        // egon.io's placeholder: the user never opened the properties panel.
        title: "Click to add title",
        description: "",
        scope: undefined,
        expectFeature: expectParallelActivities,
    },
    {
        name: "egonio_uploaded_icons.egn",
        load: () => importFixture("egonio_uploaded_icons.egn"),
        file: "egonio_uploaded_icons.egn",
        title: "Stamping a letter",
        description: "",
        // Editing the title alone makes egon.io write an empty scope.
        scope: {},
        expectFeature: expectUploadedIcons,
    },
    {
        name: "egonio_uploaded_icons.egn.svg",
        load: () =>
            decodeStoryLikeWps(
                importFixtureText("egonio_uploaded_icons.egn.svg"),
            ),
        file: "egonio_uploaded_icons.egn",
        title: "Stamping a letter",
        description: "",
        scope: {},
        expectFeature: expectUploadedIcons,
    },
];

describe("format compatibility matrix, files egon.io wrote (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    it("decodes the story egon.io embedded in its .egn.svg export", () => {
        expect(
            decodeStoryLikeWps(
                importFixtureText("egonio_uploaded_icons.egn.svg"),
            ),
        ).toEqual(importFixture("egonio_uploaded_icons.egn"));
    });

    it.each(EGONIO_ROWS)(
        "imports $name and exports it again as egon.io wrote it",
        async ({ load, file, title, description, scope, expectFeature }) => {
            diagram = await createTestDiagram();
            const written = importFixture<any>(file);

            diagram.client.import(load() as DomainStoryDocument);
            const exported: any = diagram.client.export();

            expect(Object.keys(exported)).toEqual(["iconSet", "domainStory"]);
            expect(exported.domainStory.version).toBe("4.0.0");
            expect(exported.domainStory.title).toBe(title);
            expect(exported.domainStory.description).toBe(description);
            if (scope === undefined) {
                expect(exported.domainStory).not.toHaveProperty("scope");
            } else {
                expect(exported.domainStory.scope).toEqual(scope);
            }

            // Icon names in palette order: the key order.
            expect(exported.iconSet.name).toBe(written.iconSet.name);
            expect(Object.keys(exported.iconSet.actors)).toEqual(
                Object.keys(written.iconSet.actors),
            );
            expect(Object.keys(exported.iconSet.workObjects)).toEqual(
                Object.keys(written.iconSet.workObjects),
            );
            expect(artworkOfIcons(exported.iconSet.actors)).toEqual(
                artworkOfIcons(written.iconSet.actors),
            );
            expect(artworkOfIcons(exported.iconSet.workObjects)).toEqual(
                artworkOfIcons(written.iconSet.workObjects),
            );

            expect(exported.domainStory.businessObjects).toEqual(
                expectedRecordsOfEgonioFile(written),
            );
            expectFeature(exported);

            expect(
                diagram.container.querySelectorAll("[data-element-id]").length,
            ).toBeGreaterThanOrEqual(
                written.domainStory.businessObjects.length,
            );

            // Sanitized artwork converges (ADR ICO-2): saving the export
            // again changes nothing.
            diagram.client.import(structuredClone(exported));
            expect(diagram.client.export()).toEqual(exported);
        },
    );
});
