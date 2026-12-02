import { describeEditorSessionPortContract } from "../../../__tests__/fakes/editorSessionPortContract";
import { DiagramJsEditorSessions } from "../DiagramJsEditorSessions";
import { EditorSessionOwner } from "../EditorSessionOwner";

// Browser tier: drawing a story into a session makes the canvas run (ADR TST-2).
describeEditorSessionPortContract("DiagramJsEditorSessions", () => {
    const container = document.createElement("div");
    container.style.width = "800px";
    container.style.height = "600px";
    document.body.appendChild(container);
    const owner = new EditorSessionOwner(container, "800px", "600px");
    return {
        port: new DiagramJsEditorSessions(owner),
        cleanup: () => {
            owner.destroy();
            container.remove();
        },
    };
});
