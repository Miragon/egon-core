import { html, render } from "diagram-js/lib/ui";
import Canvas from "diagram-js/lib/core/Canvas";
import EventBus from "diagram-js/lib/core/EventBus";
import VersionBox from "../../shared/infrastructure/ui/VersionBox";
import { VersionBannerPort } from "../domain/ports/VersionBannerPort";
import { listen } from "../../shared/infrastructure/eventBusListeners";

/**
 * The DOM half of {@link VersionBannerPort}, kept out of the import service.
 */
export class VersionBoxBanner implements VersionBannerPort {
    static $inject: string[] = ["canvas", "eventBus"];

    private mount: HTMLElement | null = null;

    constructor(
        private readonly canvas: Canvas,
        eventBus: EventBus,
    ) {
        listen(eventBus, "diagram.destroy", this.destroy);
    }

    show(version: string): void {
        if (!this.mount) {
            this.mount = document.createElement("div");
            this.mount.setAttribute("data-version-banner-mount", "true");
            this.canvas.getContainer().appendChild(this.mount);
        }

        render(html`<${VersionBox} version=${version} />`, this.mount);
    }

    hide(): void {
        this.destroy();
    }

    private destroy = () => {
        if (!this.mount) return;

        render(null, this.mount);
        this.mount.remove();
        this.mount = null;
    };
}
