import { assign } from "min-dash";
import { Element, Shape } from "diagram-js/lib/model/Types";
import { Rect } from "diagram-js/lib/util/Types";
import Canvas from "diagram-js/lib/core/Canvas";
import EventBus from "diagram-js/lib/core/EventBus";
import {
    DirectEditing,
    DirectEditingProvider,
} from "diagram-js-direct-editing";
import ResizeHandles from "diagram-js/lib/features/resize/ResizeHandles";
import CommandStack from "diagram-js/lib/command/CommandStack";

import { DomainStoryModeling } from "../modeling/DomainStoryModeling";
import { DomainStoryTextRenderer } from "../text-renderer/DomainStoryTextRenderer";
import { LabelDictionaryService } from "../../../labelDictionary/service";
import { DomainStoryUpdateLabelHandler } from "./handler/DomainStoryUpdateLabelHandler";
import {
    isActor,
    isAnnotation,
    isGroup,
    isWorkObject,
} from "../../../story/domain/elementPredicates";
import { getBusinessObject } from "../../../shared/infrastructure/util";
import { createAutocompleteForEdit, getLabel } from "./utils";
import { interactionFor } from "../../../story/domain/interactionPolicy";
import type { SuspendedLabelEditor } from "../../domain/ports/EditorSessionPort";
import {
    reopenInput,
    type LabelEditorInput,
} from "../../domain/model/InteractionInput";
import {
    readContentSelection,
    restoreContentSelection,
} from "./contentSelection";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

export function focusElement(element: HTMLElement) {
    // Deferred as a workaround: after a host (Angular) dialog opened, a
    // synchronous focus is lost. The root cause is unknown.
    setTimeout(() => element.focus(), 0);
}

const BEFORE_OTHER_LISTENERS = 2000;

export class DomainStoryLabelEditingProvider implements DirectEditingProvider {
    static $inject: string[] = [
        "modeling",
        "domainStoryTextRenderer",
        "domainStoryLabelDictionaryService",
        "eventBus",
        "canvas",
        "directEditing",
        "resizeHandles",
        "commandStack",
    ];

    private editedElement: Element | undefined;
    private openedWith: LabelEditorInput | undefined;
    /**
     * diagram-js closes the committed box only after the command, so while
     * the command runs a listener's view change must not reopen it.
     */
    private committing = false;

    constructor(
        private readonly modeling: DomainStoryModeling,
        private readonly domainStoryTextRenderer: DomainStoryTextRenderer,
        private readonly labelDictionaryService: LabelDictionaryService,
        private readonly eventBus: EventBus,
        private readonly canvas: Canvas,
        private readonly directEditing: DirectEditing,
        resizeHandles: ResizeHandles,
        commandStack: CommandStack,
    ) {
        commandStack.registerHandler(
            "element.updateLabel",
            DomainStoryUpdateLabelHandler,
        );

        this.directEditing.registerProvider(this);

        listen(
            eventBus,
            ["element.mousedown", "drag.init", "popupMenu.open"],
            () => this.commit(),
        );

        listen(eventBus, ["commandStack.changed"], () => {
            if (this.directEditing.isActive()) {
                this.directEditing.cancel();
            }
        });

        listen(eventBus, "directEditing.activate", (event: any) => {
            resizeHandles.removeResizers();
            const element = event.active.element;
            this.editedElement = element;
            this.openedWith = { text: this.editorContent().innerText };
            this.createAutocomplete(element);
        });

        // The first event of each close, ahead of a host's listener that
        // changes the view: what is closing is not reopened.
        listen(
            eventBus,
            [
                "directEditing.complete",
                "directEditing.cancel",
                "directEditing.deactivate",
            ],
            () => this.forgetEdited(),
            BEFORE_OTHER_LISTENERS,
        );
    }

    activate(element: Shape): any {
        const semanticObject = getBusinessObject(element);
        if (interactionFor(element, semanticObject) !== "labelEditor") {
            return;
        }
        const text = getLabel(element);

        if (text === undefined) {
            return;
        }

        const context = {
            text: text,
        };

        const bounds = this.getEditingBBox(element);

        assign(context, bounds);

        const options = {};

        if (isAnnotation(element)) {
            assign(options, {
                resizable: true,
                autoResize: true,
            });
        }

        assign(context, {
            options: options,
        });

        return context;
    }

    getEditingBBox(element: Shape) {
        const target = element.label || element;

        const bbox = this.canvas.getAbsoluteBBox(target);

        const bounds = { x: bbox.x, y: bbox.y };

        /** diagram-js `Canvas.zoom()`, not the deprecated DOM `zoom` an IDE may flag. */
        const zoom = this.canvas.zoom();
        const defaultStyle = this.domainStoryTextRenderer.getDefaultStyle();

        // take zoom into account
        const defaultFontSize = (defaultStyle?.fontSize ?? 1) * zoom,
            defaultLineHeight = defaultStyle?.lineHeight;

        const style = {
            fontFamily:
                this.domainStoryTextRenderer.getDefaultStyle()?.fontFamily,
            fontWeight:
                this.domainStoryTextRenderer.getDefaultStyle()?.fontWeight,
        };

        if (isGroup(element)) {
            assign(bounds, {
                minWidth: bbox.width / 2.5 > 125 ? bbox.width / 2.5 : 125,
                maxWidth: bbox.width,
                minHeight: 30 * zoom,
                x: bbox.x,
                y: bbox.y,
            });

            assign(style, {
                fontSize: defaultFontSize + "px",
                lineHeight: defaultLineHeight,
                paddingTop: 7 * zoom + "px",
                paddingBottom: 7 * zoom + "px",
                paddingLeft: 5 * zoom + "px",
                paddingRight: 5 * zoom + "px",
                textAlign: "left",
            });
        }

        if (isActor(element) || isWorkObject(element)) {
            assign(bounds, {
                width: bbox.width,
                minHeight: 30,
                y: bbox.y + bbox.height - 20,
                x: bbox.x,
            });

            assign(style, {
                fontSize: defaultFontSize + "px",
                lineHeight: defaultLineHeight,
                paddingTop: 7 * zoom + "px",
                paddingBottom: 7 * zoom + "px",
                paddingLeft: 5 * zoom + "px",
                paddingRight: 5 * zoom + "px",
            });
        }

        if (isAnnotation(element)) {
            assign(bounds, {
                width: bbox.width,
                height: bbox.height,
                minWidth: 30 * zoom,
                minHeight: 10 * zoom,
            });

            assign(style, {
                textAlign: "left",
                paddingTop: 7 * zoom + "px",
                paddingBottom: 7 * zoom + "px",
                paddingLeft: 5 * zoom + "px",
                paddingRight: 5 * zoom + "px",
                fontSize: defaultFontSize + "px",
                lineHeight: defaultLineHeight,
            });
        }

        return { bounds: bounds, style: style };
    }

    /**
     * `_oldText` is unused but must stay: DirectEditing calls
     * `update(element, newText, oldText, bounds)`. Only a text annotation takes
     * bounds from the edit box; others let the label handler lay out the label.
     */
    update(element: Shape, newLabel: string, _oldText: string, bounds: Rect) {
        const bbox = this.canvas.getAbsoluteBBox(element);

        let newBounds: Rect | undefined;
        if (isAnnotation(element)) {
            newBounds = {
                x: element.x,
                y: element.y,
                width: (element.width / bbox.width) * bounds.width,
                height: (element.height / bbox.height) * bounds.height,
            };
        }

        // Raw label: SVG-safety is an export-time concern, and sanitizing here
        // mangles input on canvas (e.g. "--" → "––").
        this.committing = true;
        try {
            this.modeling.updateLabel(element, newLabel, newBounds);
        } finally {
            this.committing = false;
        }
    }

    /** Its `directEditing.activate` listener gives the editor the focus. */
    open(element: Element): void {
        this.directEditing.activate(element);
    }

    /** Closes the open label editor and writes what the user typed. */
    commit(): void {
        if (
            !this.committing &&
            this.editedElement &&
            this.directEditing.isActive()
        ) {
            this.directEditing.complete();
        }
    }

    /**
     * Closes the open label editor without committing it and hands back the
     * raw typed text, trailing spaces included, and the selection
     * (ADR EDT-7).
     */
    suspend(): SuspendedLabelEditor | undefined {
        const element = this.editedElement;
        const openedWith = this.openedWith;
        if (
            this.committing ||
            !element ||
            !openedWith ||
            !this.directEditing.isActive(element)
        ) {
            return undefined;
        }
        const content = this.editorContent();
        const text = content.innerText;
        const selection = readContentSelection(content);
        this.directEditing.cancel();
        return {
            interaction: "labelEditor",
            elementId: element.id,
            text,
            openedWith,
            selection,
        };
    }

    /**
     * Reopens a suspended label editor, laid out for the current view, with
     * its typed text, or the element's current label when the user typed
     * nothing. It takes the focus back at once, so no key the user types
     * after a host's view change goes elsewhere, and the caret or selection
     * goes back where it was. An open editor has the focus: diagram-js
     * completes it when the focus leaves.
     */
    resume(
        element: Element,
        { text, openedWith, selection }: SuspendedLabelEditor,
    ): void {
        if (!this.directEditing.activate(element)) {
            return;
        }
        const content = this.editorContent();
        const reopened = reopenInput({ text }, openedWith, {
            text: content.innerText,
        });
        content.innerText = reopened.input.text;
        this.openedWith = reopened.openedWith;
        content.focus();
        restoreContentSelection(content, selection);
    }

    private forgetEdited(): void {
        this.editedElement = undefined;
        this.openedWith = undefined;
    }

    private editorContent(): HTMLElement {
        return this.directEditing.$textbox.querySelector<HTMLElement>(
            ".djs-direct-editing-content",
        )!;
    }

    private createAutocomplete(element: Element) {
        const editingBox = this.editorContent();
        focusElement(editingBox);
        createAutocompleteForEdit(
            editingBox,
            this.labelDictionaryService.workObjectLabels(),
            element,
            this.eventBus,
        );
    }
}
