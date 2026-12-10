import Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";

/** `true` marks the key as handled, so the keyboard prevents its default. */
type KeyListener = (context: any) => true | undefined;

export class DomainStoryKeyboardBindings {
    static $inject: string[] = ["keyboard", "editorActions"];

    constructor(
        private readonly keyboard: Keyboard,
        private readonly editorActions: EditorActions,
    ) {
        this.addListener(...this.selectAll());
        this.addListener(...this.toggleSpaceTool());
        this.addListener(...this.toggleLassoTool());
        this.addListener(...this.toggleHandTool());
        this.addListener(...this.activateDirectEditing());
    }

    /**
     * Looks the action up when the key is pressed, not when the bindings are
     * built: didi may build them before `domainStoryEditorActions` registers
     * its actions, and a check at that point would drop every shortcut.
     */
    private addListener(action: string, fn: KeyListener) {
        this.keyboard.addListener((context: any) =>
            this.editorActions.isRegistered(action) ? fn(context) : undefined,
        );
    }

    private selectAll(): [string, KeyListener] {
        return [
            "selectElements",
            (context: any) => {
                const event = context.keyEvent;

                if (
                    this.keyboard.isKey(["a", "A"], event) &&
                    this.keyboard.isCmd(event)
                ) {
                    this.editorActions.trigger("selectElements", {});
                    return true;
                }

                return undefined;
            },
        ];
    }

    private toggleSpaceTool(): [string, KeyListener] {
        return [
            "spaceTool",
            (context: any) => {
                const event = context.keyEvent;

                if (this.keyboard.hasModifier(event)) {
                    return undefined;
                }

                if (this.keyboard.isKey(["s", "S"], event)) {
                    this.editorActions.trigger("spaceTool", {});
                    return true;
                }

                return undefined;
            },
        ];
    }

    private toggleLassoTool(): [string, KeyListener] {
        return [
            "lassoTool",
            (context: any) => {
                const event = context.keyEvent;

                if (this.keyboard.hasModifier(event)) {
                    return undefined;
                }

                if (this.keyboard.isKey(["l", "L"], event)) {
                    this.editorActions.trigger("lassoTool", {});
                    return true;
                }

                return undefined;
            },
        ];
    }

    private toggleHandTool(): [string, KeyListener] {
        return [
            "handTool",
            (context: any) => {
                const event = context.keyEvent;

                if (this.keyboard.hasModifier(event)) {
                    return undefined;
                }

                if (this.keyboard.isKey(["h", "H"], event)) {
                    this.editorActions.trigger("handTool", {});
                    return true;
                }

                return undefined;
            },
        ];
    }

    private activateDirectEditing(): [string, KeyListener] {
        return [
            "directEditing",
            (context: any) => {
                const event = context.keyEvent;

                if (this.keyboard.hasModifier(event)) {
                    return undefined;
                }

                if (this.keyboard.isKey(["e", "E"], event)) {
                    this.editorActions.trigger("directEditing", {});
                    return true;
                }

                return undefined;
            },
        ];
    }
}
