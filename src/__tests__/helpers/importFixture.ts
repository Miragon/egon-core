import dst_1_0_0 from "../fixtures/dst_export_version_1_0_0.json";
import dst_1_1_0 from "../fixtures/dst_export_version_1_1_0.json";
import dst_1_2_0 from "../fixtures/dst_export_version_1_2_0.json";
import dst_1_3_0 from "../fixtures/dst_export_version_1_3_0.json";
import dst_1_4_0 from "../fixtures/dst_export_version_1_4_0.json";
import dst_1_5_0 from "../fixtures/dst_export_version_1_5_0.json";
import dst_2_2_0 from "../fixtures/dst_export_version_2_2_0.json";
import egn_4_0_0 from "../fixtures/egn_export_version_4_0_0.json";
import egn_cinema from "../fixtures/egn_cinema_story.egn.json";
import egonio_annotations from "../fixtures/egonio_annotations_and_nested_groups.egn?raw";
import egonio_parallel from "../fixtures/egonio_parallel_activities_without_scope.egn?raw";
import egonio_icons from "../fixtures/egonio_uploaded_icons.egn?raw";
import egonio_icons_svg from "../fixtures/egonio_uploaded_icons.egn.svg?raw";

/**
 * JSON and raw-text imports, not `node:fs`, so every tier works, browser mode
 * included. This also avoids `import.meta`, which the spec typecheck config
 * rejects. The egon.io files are imported as text, so they stay on disk
 * exactly as egon.io wrote them.
 */
const FIXTURES = {
    "dst_export_version_1_0_0.json": dst_1_0_0,
    "dst_export_version_1_1_0.json": dst_1_1_0,
    "dst_export_version_1_2_0.json": dst_1_2_0,
    "dst_export_version_1_3_0.json": dst_1_3_0,
    "dst_export_version_1_4_0.json": dst_1_4_0,
    "dst_export_version_1_5_0.json": dst_1_5_0,
    "dst_export_version_2_2_0.json": dst_2_2_0,
    "egn_export_version_4_0_0.json": egn_4_0_0,
    "egn_cinema_story.egn.json": egn_cinema,
    "egonio_annotations_and_nested_groups.egn": JSON.parse(egonio_annotations),
    "egonio_parallel_activities_without_scope.egn": JSON.parse(egonio_parallel),
    "egonio_uploaded_icons.egn": JSON.parse(egonio_icons),
} as const;

export type FixtureName = keyof typeof FIXTURES;

const TEXT_FIXTURES = {
    "egonio_uploaded_icons.egn.svg": egonio_icons_svg,
} as const;

export type TextFixtureName = keyof typeof TEXT_FIXTURES;

/** The file's text as it is on disk, for fixtures that are not JSON. */
export function importFixtureText(name: TextFixtureName): string {
    return TEXT_FIXTURES[name];
}

/**
 * Deep-cloned because JSON imports are cached singletons: a spec that mutates a
 * fixture would otherwise corrupt it for every later spec.
 */
export function importFixture<T = unknown>(name: FixtureName): T {
    return structuredClone(FIXTURES[name]) as T;
}
