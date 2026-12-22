import { Dictionary } from "../../story/domain/dictionary";
import type { IconSet } from "../../story/domain/iconSet";
import {
    type ChosenIconSet,
    HostIconRegistrations,
} from "./HostIconRegistrations";
import { artworkOf } from "./iconSetArtwork";

/**
 * The icon catalog of one editor session: artwork by icon name, kept whether
 * or not the icon is still in the icon set (ADR ICO-4). It holds what the
 * host registered and what this session's story document brought, and it
 * knows which is which, so only the host's registrations carry over to the
 * session of a story document imported next (ADR ICO-7).
 */
export class IconCatalog {
    private registrations: HostIconRegistrations;
    private readonly artwork: Dictionary<string>;

    constructor(registrations = HostIconRegistrations.none()) {
        this.registrations = registrations;
        this.artwork = registrations.artwork();
    }

    /** `addIcon`. */
    registerByHost(iconName: string, artwork: string): void {
        this.registrations = this.registrations.withArtwork(iconName, artwork);
        this.show(iconName, artwork);
    }

    /** `loadIcons` and `initialIconSet`. */
    chooseHostIconSet(iconSet: ChosenIconSet): void {
        this.registrations = this.registrations.withChosenIconSet(iconSet);
        this.showAll(iconSet);
    }

    /** The icon set a story document brought; the host registers none of it. */
    receiveDocumentIconSet(iconSet: IconSet): void {
        this.showAll(iconSet);
    }

    artworkFor(iconName: string): string | undefined {
        return this.artwork.find(iconName);
    }

    toDictionary(): Dictionary<string> {
        const copy = new Dictionary<string>();
        copy.appendDict(this.artwork);
        return copy;
    }

    /** All that the session of a story document imported next may draw on. */
    hostRegistrations(): HostIconRegistrations {
        return this.registrations;
    }

    private showAll(iconSet: ChosenIconSet): void {
        artworkOf(iconSet)
            .all()
            .forEach(({ key, value }) => this.show(key, value));
    }

    private show(iconName: string, artwork: string): void {
        this.artwork.delete(iconName);
        this.artwork.set(iconName, artwork);
    }
}
