import PreviewSupport from "diagram-js/lib/features/preview-support/PreviewSupport";
import type { ElementLike } from "diagram-js/lib/core/Types";

const MARKER_PROPERTIES = ["marker-start", "marker-mid", "marker-end"] as const;

const LOCAL_REFERENCE = /^url\(["']?#/;

/** The custom property that holds a marker property while it is set aside. */
const asideOf = (property: string): string => `--egon-aside-${property}`;

/**
 * diagram-js's previews for artwork that styles an SVG marker as anything but
 * a reference, such as `none` or `inherit`. diagram-js reads every marker in a
 * style as `url(#…)` and throws on the rest, which cancels the drag or the
 * placement (ADR ICO-2).
 *
 * The declarations wait in custom properties of the same style while
 * diagram-js copies the graphics, because the copy carries them along to the
 * right node. The drawing on the canvas is never changed, and the preview
 * cascades as the drawing does. No drawn artwork holds a custom property of
 * its own: the icon sanitizer drops them.
 */
export class MarkerSafePreviewSupport extends PreviewSupport {
    override addDragger(
        element: ElementLike,
        group: SVGElement,
        gfx: SVGElement = this.getGfx(element),
        className?: string,
    ): SVGElement {
        if (!styledNodes(gfx).some(hasMarkerToSetAside)) {
            return super.addDragger(element, group, gfx, className);
        }
        const source = gfx.cloneNode(true) as SVGElement;
        styledNodes(source).forEach(setMarkersAside);
        const preview = super.addDragger(element, group, source, className);
        styledNodes(preview).forEach(putMarkersBack);
        return preview;
    }
}

function styledNodes(gfx: SVGElement): SVGElement[] {
    return Array.from(gfx.querySelectorAll<SVGElement>("[style]"));
}

function hasMarkerToSetAside({ style }: SVGElement): boolean {
    return MARKER_PROPERTIES.some((property) => isUnreadable(style, property));
}

function isUnreadable(style: CSSStyleDeclaration, property: string): boolean {
    const value = style.getPropertyValue(property);
    return value !== "" && !LOCAL_REFERENCE.test(value);
}

function setMarkersAside({ style }: SVGElement): void {
    for (const property of MARKER_PROPERTIES) {
        if (isUnreadable(style, property)) {
            moveDeclaration(style, property, asideOf(property));
        }
    }
}

function putMarkersBack({ style }: SVGElement): void {
    for (const property of MARKER_PROPERTIES) {
        if (style.getPropertyValue(asideOf(property)) !== "") {
            moveDeclaration(style, asideOf(property), property);
        }
    }
}

function moveDeclaration(
    style: CSSStyleDeclaration,
    from: string,
    to: string,
): void {
    const value = style.getPropertyValue(from);
    const priority = style.getPropertyPriority(from);
    style.removeProperty(from);
    style.setProperty(to, value, priority);
}
