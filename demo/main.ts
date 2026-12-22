import "egon-core/style.css";
import "./styles.css";

import {
    EgonClient,
    type DomainStoryDocument,
    type ReplayState,
    type SvgExportResult,
} from "egon-core";
import { starterIcons } from "egon-core/icons";

function requiredElement<T extends Element>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) {
        throw new Error(`The demo page is missing ${selector}.`);
    }
    return element;
}

const canvas = requiredElement<HTMLElement>("#canvas");
const jsonEditor = requiredElement<HTMLTextAreaElement>("#story-json");
const status = requiredElement<HTMLElement>("#status");
const newStoryButton = requiredElement<HTMLButtonElement>("#new-story");
const exportButton = requiredElement<HTMLButtonElement>("#export-json");
const importButton = requiredElement<HTMLButtonElement>("#import-json");
const exportSvgButton = requiredElement<HTMLButtonElement>("#export-svg");
const svgMarkup = requiredElement<HTMLTextAreaElement>("#story-svg");
const svgPreview = requiredElement<HTMLImageElement>("#svg-preview");
const svgSize = requiredElement<HTMLElement>("#svg-size");
const replayStartButton = requiredElement<HTMLButtonElement>("#replay-start");
const replayPreviousButton =
    requiredElement<HTMLButtonElement>("#replay-previous");
const replayNextButton = requiredElement<HTMLButtonElement>("#replay-next");
const replayStopButton = requiredElement<HTMLButtonElement>("#replay-stop");
const replayState = requiredElement<HTMLElement>("#replay-state");

let client: EgonClient | undefined;
let storyChanged: (() => void) | undefined;
let importRepaired: (() => void) | undefined;
let replayChanged: ((state: ReplayState) => void) | undefined;
let svgPreviewUrl: string | undefined;

function setStatus(message: string, kind: "ready" | "error" = "ready") {
    status.textContent = message;
    status.dataset["state"] = kind;
}

function showReplay(state: ReplayState | undefined) {
    const active = state?.active === true && state.stepIndex !== null;
    replayState.textContent = active
        ? `Replay step ${state.stepIndex! + 1} of ${state.stepCount}.`
        : "Replay off.";
    replayPreviousButton.disabled = !active;
    replayNextButton.disabled = !active;
    replayStopButton.disabled = !active;
}

function showSvg({ svg, width, height }: SvgExportResult) {
    svgMarkup.value = svg;
    svgSize.textContent = `${width} × ${height}`;
    // A blob URL, as a host would use, rather than a data URL in the markup.
    if (svgPreviewUrl) {
        URL.revokeObjectURL(svgPreviewUrl);
    }
    svgPreviewUrl = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml" }),
    );
    svgPreview.src = svgPreviewUrl;
    svgPreview.hidden = false;
}

function disposeClient() {
    if (!client) {
        return;
    }
    if (storyChanged) {
        client.off("story.changed", storyChanged);
    }
    if (importRepaired) {
        client.off("import.repaired", importRepaired);
    }
    if (replayChanged) {
        client.off("replay.changed", replayChanged);
    }
    client.destroy();
    client = undefined;
    storyChanged = undefined;
    importRepaired = undefined;
    replayChanged = undefined;
    showReplay(undefined);
}

async function createClient() {
    disposeClient();
    canvas.replaceChildren();

    const nextClient = await EgonClient.create({
        container: canvas,
        initialIconSet: starterIcons,
    });

    storyChanged = () => setStatus("Story changed.");
    importRepaired = () =>
        setStatus("Imported story was repaired while loading.", "error");
    replayChanged = showReplay;
    nextClient.on("story.changed", storyChanged);
    nextClient.on("import.repaired", importRepaired);
    nextClient.on("replay.changed", replayChanged);
    client = nextClient;
    setStatus("Editor ready.");
}

newStoryButton.addEventListener("click", async () => {
    try {
        await createClient();
        setStatus("New empty story ready.");
    } catch (error) {
        setStatus(`Could not create story: ${String(error)}`, "error");
    }
});

exportButton.addEventListener("click", () => {
    if (!client) {
        setStatus("The editor is not ready yet.", "error");
        return;
    }
    jsonEditor.value = JSON.stringify(client.export(), null, 2);
    setStatus("Story exported to the JSON panel.");
});

importButton.addEventListener("click", () => {
    if (!client) {
        setStatus("The editor is not ready yet.", "error");
        return;
    }
    try {
        const document = JSON.parse(jsonEditor.value) as DomainStoryDocument;
        client.import(document);
        setStatus("Story imported from the JSON panel.");
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setStatus(`Could not import JSON: ${message}`, "error");
    }
});

exportSvgButton.addEventListener("click", async () => {
    if (!client) {
        setStatus("The editor is not ready yet.", "error");
        return;
    }
    try {
        showSvg(await client.exportSVG());
        setStatus("SVG exported to the SVG panel.");
    } catch (error) {
        setStatus(`Could not export SVG: ${String(error)}`, "error");
    }
});

function replayAction(action: (client: EgonClient) => ReplayState) {
    return () => {
        if (!client) {
            setStatus("The editor is not ready yet.", "error");
            return;
        }
        showReplay(action(client));
    };
}

replayStartButton.addEventListener(
    "click",
    replayAction((current) => current.startReplay()),
);
replayPreviousButton.addEventListener(
    "click",
    replayAction((current) => current.previousReplayStep()),
);
replayNextButton.addEventListener(
    "click",
    replayAction((current) => current.nextReplayStep()),
);
replayStopButton.addEventListener(
    "click",
    replayAction((current) => current.stopReplay()),
);

void createClient().catch((error) => {
    setStatus(`Could not start editor: ${String(error)}`, "error");
});

if (import.meta.hot) {
    import.meta.hot.dispose(disposeClient);
}
