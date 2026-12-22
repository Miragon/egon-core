import {
    derivedIdentifier,
    type DerivedIdentifier,
} from "../../../shared/domain/derivedIdentifier";

/** The id of a definition in one drawing of an icon's artwork. */
export type ArtworkId = DerivedIdentifier<"artworkId">;

/** One drawing of an artwork: the element it shows, and who draws it. */
export interface ArtworkDrawing {
    /** Keeps the drawings of two renderers on one page apart. */
    readonly rendererId: string;
    readonly elementId: string;
}

/**
 * Only artwork ids begin with it, so no drawing reaches an id the editor
 * gives anything else.
 */
const ARTWORK_ID_PREFIX = "egon-artwork";

/** The ARIA attributes that hold a list of ids. */
const ARIA_ID_LISTS: readonly string[] = [
    "aria-labelledby",
    "aria-describedby",
    "aria-controls",
    "aria-owns",
    "aria-flowto",
    "aria-activedescendant",
    "aria-details",
    "aria-errormessage",
];

const FRAGMENT_URL = /url\(\s*(["']?)#([^"')\s]+)\1\s*\)/g;
// HTML splits an id list at ASCII whitespace; any other may sit in an id.
const ID_IN_LIST = /[^\t\n\f\r ]+/g;

/**
 * The ids of one drawing of an artwork. The canvas draws artwork inline, so
 * an id inside it shares one document with every other drawing, every other
 * client on the page and diagram-js's own definitions, and a reference
 * resolves to the first element with that id. Each drawing therefore spells
 * every id it defines and every id it refers to with its renderer and its
 * element, injectively (ADR ARC-12): it refers to its own definitions, and to
 * nothing outside when it names an id it does not define. The artwork the
 * icon catalog keeps and a story document saves stays as it was given.
 */
export class ArtworkIdScope {
    constructor(private readonly drawing: ArtworkDrawing) {}

    /**
     * The value an attribute of the drawn artwork takes. `name` is the local
     * name, so `xlink:href` is `href`.
     */
    attributeValue(name: string, value: string): string {
        if (name === "id") return this.id(value);
        if (name === "href") {
            return value.startsWith("#")
                ? `#${this.id(value.slice(1))}`
                : value;
        }
        if (ARIA_ID_LISTS.includes(name)) {
            return value.replace(ID_IN_LIST, (given) => this.id(given));
        }
        return value.replace(
            FRAGMENT_URL,
            (_url, _quote, given: string) => `url(#${this.id(given)})`,
        );
    }

    private id(given: string): ArtworkId {
        return derivedIdentifier(ARTWORK_ID_PREFIX, [
            this.drawing.rendererId,
            this.drawing.elementId,
            given,
        ]);
    }
}
