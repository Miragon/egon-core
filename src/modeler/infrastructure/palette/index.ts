import SpaceTool from "diagram-js/lib/features/space-tool";
import LassoToolModule from "diagram-js/lib/features/lasso-tool";
import PaletteModule from "diagram-js/lib/features/palette";
import CreateModule from "diagram-js/lib/features/create";
import RulesModule from "diagram-js/lib/features/rules";
import SelectionModule from "diagram-js/lib/features/selection";
import DraggingModule from "diagram-js/lib/features/dragging";
import IconDictionaryService from "../../../iconSet/service";
import StoryGraphModule from "../elements/storyGraphModule";
import DomainStoryInteractions from "../interaction";
import DomainStoryModeling from "../modeling";
import DomainStoryCanvasViewport from "../viewport";

import { DomainStoryPaletteProvider } from "./DomainStoryPalette";
import { NO_HOST_FREE_AREA } from "./hostFreeArea";
import { PaletteTooltipTeardown } from "./PaletteTooltipTeardown";
import { PointerlessPlacement } from "./PointerlessPlacement";

export default {
    __depends__: [
        IconDictionaryService,
        CreateModule,
        SpaceTool,
        LassoToolModule,
        PaletteModule,
        RulesModule,
        SelectionModule,
        DraggingModule,
        StoryGraphModule,
        DomainStoryModeling,
        DomainStoryCanvasViewport,
        DomainStoryInteractions,
    ],
    __init__: ["domainStoryPaletteProvider", "paletteTooltipTeardown"],
    domainStoryPaletteProvider: ["type", DomainStoryPaletteProvider],
    pointerlessPlacement: ["type", PointerlessPlacement],
    domainStoryFreeArea: ["value", NO_HOST_FREE_AREA],
    paletteTooltipTeardown: ["type", PaletteTooltipTeardown],
};
