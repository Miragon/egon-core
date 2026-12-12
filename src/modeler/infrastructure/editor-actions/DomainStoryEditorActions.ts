import EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import Canvas from "diagram-js/lib/core/Canvas";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import SpaceTool from "diagram-js/lib/features/space-tool/SpaceTool";
import Selection from "diagram-js/lib/features/selection/Selection";
import LassoTool from "diagram-js/lib/features/lasso-tool/LassoTool";
import HandTool from "diagram-js/lib/features/hand-tool/HandTool";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";

export class DomainStoryEditorActions {
    static $inject: string[] = [
        "editorActions",
        "canvas",
        "elementRegistry",
        "selection",
        "spaceTool",
        "lassoTool",
        "handTool",
        "domainStoryInteractions",
    ];

    constructor(
        editorActions: EditorActions,
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        private readonly selection: Selection,
        private readonly spaceTool: SpaceTool,
        private readonly lassoTool: LassoTool,
        private readonly handTool: HandTool,
        private readonly interactions: DomainStoryInteractions,
    ) {
        const actions = {
            selectElements: this.selectAll(),
            spaceTool: this.toggleSpaceTool(),
            lassoTool: this.toggleLassoTool(),
            handTool: this.toggleHandTool(),
            directEditing: this.activateDirectEditing(),
        };

        editorActions.register(actions);
    }

    /** Excludes the invisible root element. */
    private selectAll(): () => void {
        return () => {
            const rootElement = this.canvas.getRootElement();

            const elements = this.elementRegistry.filter(function (element) {
                return element !== rootElement;
            });

            this.selection.select(elements);

            return elements;
        };
    }

    private toggleSpaceTool(): () => void {
        return () => {
            this.spaceTool.toggle();
        };
    }

    private toggleLassoTool(): () => void {
        return () => {
            this.lassoTool.toggle();
        };
    }

    private toggleHandTool(): () => void {
        return () => {
            this.handTool.toggle();
        };
    }

    /** Opens what a double-click opens: label editor or activity popup. */
    private activateDirectEditing(): () => void {
        return () => {
            const [selected] = this.selection.get();

            if (selected) {
                this.interactions.open(selected);
            }
        };
    }
}
