import "egon-core/style.css";
import "./styles.css";

import {
    createCollaborativeModeler,
    mergeDomainStoryText,
} from "egon-core/collaborative";
import { defaultIcons } from "egon-core/icons";

function requiredElement<T extends Element>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) {
        throw new Error(`The demo page is missing ${selector}.`);
    }
    return element;
}

const canvas = requiredElement<HTMLElement>("#canvas");
const storyText = requiredElement<HTMLTextAreaElement>("#story-text");
const status = requiredElement<HTMLElement>("#status");
const contentChanges = requiredElement<HTMLElement>("#content-changes");
const exportButton = requiredElement<HTMLButtonElement>("#export-text");
const importButton = requiredElement<HTMLButtonElement>("#import-text");
const mergeButton = requiredElement<HTMLButtonElement>("#merge-text");
const destroyButton = requiredElement<HTMLButtonElement>("#destroy-client");

function setStatus(message: string, kind: "ready" | "error" = "ready") {
    status.textContent = message;
    status.dataset["state"] = kind;
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/** The contract's error class lives in `@miragon/modeler-api`; its name and ids are enough here. */
function conflictingIdsOf(error: unknown): readonly string[] | undefined {
    if (
        error instanceof Error &&
        error.name === "MergeConflictError" &&
        Array.isArray((error as { conflictingIds?: unknown }).conflictingIds)
    ) {
        return (error as unknown as { conflictingIds: string[] })
            .conflictingIds;
    }
    return undefined;
}

const client = createCollaborativeModeler();
client.attachTo(canvas);
client.extensions.loadIcons(defaultIcons);

// The text both sides last agreed on: the base of the next merge.
let lastSyncedText = "";
let changeCount = 0;

async function start() {
    // The empty story with the starter icons, as a host's first document.
    await client.importText(client.exportText());
    lastSyncedText = client.exportText();
    client.onContentChanged(() => {
        changeCount += 1;
        contentChanges.textContent = String(changeCount);
    });
    setStatus("Editor ready.");
}

exportButton.addEventListener("click", () => {
    storyText.value = client.exportText();
    lastSyncedText = storyText.value;
    setStatus("Story text exported.");
});

importButton.addEventListener("click", async () => {
    try {
        await client.importText(storyText.value);
        lastSyncedText = client.exportText();
        setStatus("Story text imported.");
    } catch (error) {
        setStatus(`Import rejected: ${describeError(error)}`, "error");
    }
});

mergeButton.addEventListener("click", async () => {
    let merged: string;
    try {
        merged = mergeDomainStoryText(
            lastSyncedText,
            storyText.value,
            client.exportText(),
        );
    } catch (error) {
        const conflictingIds = conflictingIdsOf(error);
        setStatus(
            conflictingIds && conflictingIds.length > 0
                ? `Merge conflict at ${conflictingIds.join(", ")}.`
                : `Merge failed: ${describeError(error)}`,
            "error",
        );
        return;
    }
    try {
        await client.importText(merged);
        lastSyncedText = merged;
        storyText.value = merged;
        setStatus("Story texts merged.");
    } catch (error) {
        setStatus(`Import rejected: ${describeError(error)}`, "error");
    }
});

destroyButton.addEventListener("click", () => {
    client.destroy();
    for (const button of [exportButton, importButton, mergeButton]) {
        button.disabled = true;
    }
    setStatus("Client destroyed.");
});

start().catch((error: unknown) => {
    setStatus(`Could not start the editor: ${describeError(error)}`, "error");
});
