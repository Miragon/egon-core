import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element } from "diagram-js/lib/model/Types";

import { originAdjustment } from "../../domain/model/OriginAlignment";
import type { AlignToOriginContext } from "./handler/AlignToOriginHandler";

/** Aligns the story to the origin when a host asks for it (ADR EDT-1). */
export class AlignToOrigin {
    static $inject: string[] = ["canvas", "elementRegistry", "commandStack"];

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        private readonly commandStack: CommandStack,
    ) {}

    /** Runs no command when the canvas is empty or the story aligned. */
    align(): void {
        const root = this.canvas.getRootElement();
        const elements = this.elementRegistry.filter(
            (element) => element !== root,
        ) as Element[];
        if (elements.length === 0) return;

        const adjustment = originAdjustment(this.canvas.viewbox().inner);
        if (!adjustment) return;

        const context: AlignToOriginContext = { elements, adjustment };
        this.commandStack.execute("story.alignToOrigin", context);
    }
}
