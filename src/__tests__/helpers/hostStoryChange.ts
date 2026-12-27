import type { EgonClient } from "../../modeler/service/EgonClient";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { aStory, type DocumentIconSet } from "../builders/aStory";
import { TEST_ICON_SET } from "./testIconSet";

/**
 * The change to the story a host can ask for through the public API, for
 * specs about what follows from any such change. The import before it runs no
 * command, so the rename is the only one.
 */

const REPORT = "Report";

/** One work object, whose label `renameReport` changes. */
export function storyWithReport(
    iconSet: DocumentIconSet = TEST_ICON_SET,
): DomainStoryDocument {
    return aStory()
        .workObject("shape_report", { label: REPORT })
        .toDocument(iconSet);
}

/** Runs exactly one command on a story with a work object labeled "Report". */
export function renameReport(client: EgonClient): void {
    client.renameLabels([
        { category: "workObject", originalLabel: REPORT, label: "Summary" },
    ]);
}
