import EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import Canvas from "diagram-js/lib/core/Canvas";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import SpaceTool from "diagram-js/lib/features/space-tool/SpaceTool";
import Selection from "diagram-js/lib/features/selection/Selection";
import LassoTool from "diagram-js/lib/features/lasso-tool/LassoTool";
import HandTool from "diagram-js/lib/features/hand-tool/HandTool";
import { DirectEditing } from "diagram-js-direct-editing";
import { DomainStoryPopupService } from "../popup/DomainStoryPopupService";

export class DomainStoryEditorActions {
    static $inject: string[] = [
        "editorActions",
        "canvas",
        "elementRegistry",
        "selection",
        "spaceTool",
        "lassoTool",
        "handTool",
        "directEditing",
        "domainStoryNumberingUi",
    ];

    constructor(
        editorActions: EditorActions,
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        private readonly selection: Selection,
        private readonly spaceTool: SpaceTool,
        private readonly lassoTool: LassoTool,
        private readonly handTool: HandTool,
        private readonly directEditing: DirectEditing,
        private readonly activityPopup: DomainStoryPopupService,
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

    /**
     * An activity is edited in the activity popup, as on a double-click
     * (ADR EDT-8).
     */
    private activateDirectEditing(): () => void {
        return () => {
            const [selected] = this.selection.get();

            if (selected && !this.activityPopup.openIfActivity(selected)) {
                this.directEditing.activate(selected);
            }
        };
    }
}
