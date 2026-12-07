import { Dictionary } from "../../story/domain/dictionary";
import { IconSet } from "../../story/domain/iconSet";
import { ElementTypes } from "../../story/domain/elementTypes";
import { sanitizeForCss } from "../../shared/domain/sanitizer";
import { IconStyleSheetPort } from "../domain/ports/IconStyleSheetPort";
import { IconSanitizerPort } from "../domain/ports/IconSanitizerPort";
import type { IconCategory } from "../domain/IconTypes";
import { IconCatalog } from "../domain/IconCatalog";
import type {
    ChosenIconSet,
    HostIconRegistrations,
} from "../domain/HostIconRegistrations";
import { artworkOf } from "../domain/iconSetArtwork";

export const ICON_CSS_CLASS_PREFIX = "icon-domain-story-";

export class IconDictionaryService {
    static $inject: string[] = [
        "domainStoryIconStyleSheet",
        "domainStoryIconSanitizer",
    ];

    private selectedActorsDictionary = new Dictionary<string>();
    private selectedWorkObjectsDictionary = new Dictionary<string>();

    // Instance-owned so two EgonClient instances on one page never share icons
    // (ADR ARC-5).
    private catalog = new IconCatalog();

    // Kept here so export can round-trip it; the element registry holds no
    // icon-set metadata.
    private iconSetName = "";

    // Required: a defaulted port would let DOM coupling back into this service.
    constructor(
        private readonly iconStyleSheet: IconStyleSheetPort,
        private readonly iconSanitizer: IconSanitizerPort,
    ) {}

    registerIconForType(type: ElementTypes, name: string, src: string): void {
        if (name.includes(type)) {
            throw new Error("Name should not include type!");
        }

        this.getSelectedDictionary(type).set(
            name,
            this.iconSanitizer.sanitize(src),
        );
    }

    /**
     * Artwork is shared by name: the other category's entry of the same name is
     * refreshed too, but never added. Sanitizing finishes before the first
     * mutation, so a rejected update changes nothing.
     */
    upsertIconForType(type: ElementTypes, name: string, src: string): string {
        const selected = this.getSelectedDictionary(type);
        if (name.includes(type)) {
            throw new Error("Name should not include type!");
        }
        const sanitized = this.iconSanitizer.sanitize(src);
        const otherSelected =
            type === ElementTypes.ACTOR
                ? this.selectedWorkObjectsDictionary
                : this.selectedActorsDictionary;

        this.catalog.registerByHost(name, sanitized);
        // In place: new artwork keeps the icon where the order put it.
        selected.replace(name, sanitized);
        if (otherSelected.has(name)) {
            otherSelected.replace(name, sanitized);
        }

        return sanitized;
    }

    unregisterIconForType(type: ElementTypes, name: string): void {
        if (name.includes(type)) {
            throw new Error("Name should not include type!");
        }

        this.getSelectedDictionary(type).delete(name);
    }

    /** The host chose this icon set (`loadIcons`, `defaultIcons`). */
    updateIconRegistries(config: ChosenIconSet): void {
        const sanitizedConfig: ChosenIconSet = {
            name: config.name,
            actors: this.sanitizeDictionary(config.actors),
            workObjects: this.sanitizeDictionary(config.workObjects),
        };
        this.catalog.chooseHostIconSet(sanitizedConfig);
        this.addIconsToCss(artworkOf(sanitizedConfig));

        // Import replaces the selection rather than merging (ADR ICO-3). A
        // set without a name keeps the shown story's name, so reloading icons
        // after an import does not strip it from the next export.
        this.setIconSet({
            ...sanitizedConfig,
            name: sanitizedConfig.name ?? this.iconSetName,
        });
    }

    /**
     * Selects the icon set an imported story document gets (ADR ICO-7): its
     * own, whose artwork the catalog shows without the host registering it,
     * or the icon set the host chose last.
     */
    importDocumentIconSet(documentIconSet: IconSet | undefined): IconSet {
        const iconSet = this.sanitizeIconSet(
            this.catalog.hostRegistrations().iconSetFor(documentIconSet),
        );
        this.catalog.receiveDocumentIconSet(iconSet);
        this.addIconsToCss(artworkOf(iconSet));
        this.setIconSet(iconSet);
        return iconSet;
    }

    /** All that the session of a story document imported next may draw on. */
    hostRegistrations(): HostIconRegistrations {
        return this.catalog.hostRegistrations();
    }

    /**
     * Seeds a new editor session with the host's sanitized registrations. The
     * stylesheet is emptied first, so a session that showed a story document
     * before keeps none of that document's artwork (ADR ICO-7). Clearing the
     * canvas does not reset the catalog, so a session that draws into a
     * cleared canvas, also to draw the previous document again, calls this
     * first with registrations taken before the first clear.
     */
    restoreHostRegistrations(registrations: HostIconRegistrations): void {
        this.catalog = new IconCatalog(
            registrations.mapArtwork((artwork) =>
                this.iconSanitizer.sanitize(artwork),
            ),
        );
        this.iconStyleSheet.clearIconStyles();
        this.addIconsToCss(this.catalog.toDictionary());
    }

    /** The icon names a reference in the given story document may resolve to. */
    resolvableIconNames(
        documentIconSet: IconSet | undefined,
    ): ReadonlySet<string> {
        return this.catalog
            .hostRegistrations()
            .resolvableIconNames(documentIconSet);
    }

    addIMGToIconDictionary(input: string, name: string): string {
        const sanitized = this.iconSanitizer.sanitize(input);
        this.catalog.registerByHost(name, sanitized);
        return sanitized;
    }

    addIconsToCss(icons: Dictionary<string>) {
        icons.keysArray().forEach((key) => {
            this.iconStyleSheet.addIconStyle(
                this.getCSSClassOfIcon(key),
                this.iconSanitizer.sanitize(icons.get(key)),
            );
        });
    }

    getFullDictionary(): Dictionary<string> {
        return this.catalog.toDictionary();
    }

    getIconsAssignedAs(type: ElementTypes): Dictionary<string> {
        if (type === ElementTypes.ACTOR) {
            return this.selectedActorsDictionary;
        } else if (type === ElementTypes.WORKOBJECT) {
            return this.selectedWorkObjectsDictionary;
        }
        return new Dictionary<string>();
    }

    getCSSClassOfIcon(name: string): string {
        return ICON_CSS_CLASS_PREFIX + sanitizeForCss(name);
    }

    /**
     * The icon catalog first, then the selected dictionaries for registrations that
     * bypass it. Returns "" on a miss, so an element whose icon is absent
     * renders empty instead of crashing the render pass.
     */
    getIconSource(name: string): string {
        return (
            this.catalog.artworkFor(name) ??
            this.selectedActorsDictionary.find(name) ??
            this.selectedWorkObjectsDictionary.find(name) ??
            ""
        );
    }

    getActorsDictionary(): Dictionary<string> {
        return this.selectedActorsDictionary;
    }

    getWorkObjectsDictionary(): Dictionary<string> {
        return this.selectedWorkObjectsDictionary;
    }

    getIconSetName(): string {
        return this.iconSetName;
    }

    /** Reorders a selected category after validating an exact permutation. */
    setIconOrder(category: IconCategory, names: readonly string[]): boolean {
        const type =
            category === "actor"
                ? ElementTypes.ACTOR
                : category === "workObject"
                  ? ElementTypes.WORKOBJECT
                  : undefined;
        if (!type) {
            throw new TypeError(`Unknown icon category: ${String(category)}`);
        }

        const current = this.getSelectedDictionary(type);
        const currentNames = current.keysArray();
        if (new Set(names).size !== names.length) {
            throw new Error(`Icon order for ${category} contains duplicates`);
        }
        if (
            names.length !== currentNames.length ||
            names.some((name) => !current.has(name))
        ) {
            throw new Error(
                `Icon order for ${category} must be an exact permutation of the selected names`,
            );
        }
        if (names.every((name, index) => name === currentNames[index])) {
            return false;
        }

        const reordered = new Dictionary<string>();
        names.forEach((name) => reordered.set(name, current.get(name)));
        if (type === ElementTypes.ACTOR) {
            this.selectedActorsDictionary = reordered;
        } else {
            this.selectedWorkObjectsDictionary = reordered;
        }
        return true;
    }

    setIconSet(iconSet: IconSet): void {
        const sanitized = this.sanitizeIconSet(iconSet);
        this.iconSetName = sanitized.name;
        this.selectedActorsDictionary = sanitized.actors;
        this.selectedWorkObjectsDictionary = sanitized.workObjects;
    }

    private sanitizeIconSet(iconSet: IconSet): IconSet {
        return {
            name: iconSet.name ?? "",
            actors: this.sanitizeDictionary(iconSet.actors),
            workObjects: this.sanitizeDictionary(iconSet.workObjects),
        };
    }

    private sanitizeDictionary(source: Dictionary<string>): Dictionary<string> {
        const sanitized = new Dictionary<string>();
        source.keysArray().forEach((name) => {
            sanitized.set(name, this.iconSanitizer.sanitize(source.get(name)));
        });
        return sanitized;
    }

    private getSelectedDictionary(type: ElementTypes): Dictionary<string> {
        if (type === ElementTypes.ACTOR) {
            return this.selectedActorsDictionary;
        }
        if (type === ElementTypes.WORKOBJECT) {
            return this.selectedWorkObjectsDictionary;
        }
        throw new Error(`Unsupported icon element type: ${type}`);
    }
}
