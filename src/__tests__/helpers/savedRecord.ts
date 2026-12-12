import { expect } from "vitest";

import type { DomainStoryExportService } from "../../story/service";

/** An element record as an export saves it, read as JSON. */
export type SavedRecord = Readonly<Record<string, unknown>>;

/**
 * The element record the export saves for `id`, in the story document a host
 * would save now. The export projects position, size, group, ends and
 * waypoints from the canvas (ADR DOC-3, ADR DOC-4), so this is where a spec
 * reads them, not the record the canvas element holds.
 */
export function savedRecord(
    services: { get<T>(token: string): T },
    id: string,
): SavedRecord {
    const record = savedRecords(services).find(
        (candidate) => candidate["id"] === id,
    );
    expect(record, `no saved element record ${id}`).toBeDefined();
    return record!;
}

/** Every element record the export saves, as JSON. */
export function savedRecords(services: {
    get<T>(token: string): T;
}): readonly SavedRecord[] {
    return services
        .get<DomainStoryExportService>("domainStoryExportService")
        .createDocument().domainStory
        .businessObjects as unknown as readonly SavedRecord[];
}
