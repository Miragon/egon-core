import { Dictionary } from "../../story/domain/dictionary";
import type { IconSet } from "../../story/domain/iconSet";
import { artworkOf } from "./iconSetArtwork";

/** An icon set as the host chooses it: `loadIcons` may leave out the name. */
export type ChosenIconSet = Omit<IconSet, "name"> & { readonly name?: string };

/**
 * What the host registered with a client (`initialIconSet`, `loadIcons`,
 * `addIcon`): artwork by icon name and the icon set the host chose last. It
 * outlives every story document, so it is all that a story document imported
 * later may draw on besides itself (ADR ICO-7). A value: registering returns
 * new registrations.
 */
export class HostIconRegistrations {
    private constructor(
        private readonly registeredArtwork: Dictionary<string>,
        private readonly chosenIconSet: IconSet | undefined,
    ) {}

    static none(): HostIconRegistrations {
        return new HostIconRegistrations(new Dictionary<string>(), undefined);
    }

    /**
     * Artwork is shared by name (ADR ICO-4), so the chosen icon set shows the
     * new artwork under that name too, but gains no name: an icon-set edit
     * belongs to the story it was made in (ADR ICO-6).
     */
    withArtwork(iconName: string, artwork: string): HostIconRegistrations {
        const registeredArtwork = copyOf(this.registeredArtwork);
        replace(registeredArtwork, iconName, artwork);
        const chosenIconSet = this.chosenIconSet
            ? copyIconSet(this.chosenIconSet)
            : undefined;
        if (chosenIconSet) {
            refresh(chosenIconSet.actors, iconName, artwork);
            refresh(chosenIconSet.workObjects, iconName, artwork);
        }
        return new HostIconRegistrations(registeredArtwork, chosenIconSet);
    }

    /**
     * Registers every icon of the set, an actor over a same-named work object.
     * A set without a name keeps the name the host chose before: the name of
     * the story document shown at the time is not the host's choice.
     */
    withChosenIconSet(iconSet: ChosenIconSet): HostIconRegistrations {
        const registeredArtwork = copyOf(this.registeredArtwork);
        artworkOf(iconSet)
            .all()
            .forEach(({ key, value }) =>
                replace(registeredArtwork, key, value),
            );
        return new HostIconRegistrations(
            registeredArtwork,
            copyIconSet({
                ...iconSet,
                name: iconSet.name ?? this.chosenIconSet?.name ?? "",
            }),
        );
    }

    artworkFor(iconName: string): string | undefined {
        return this.registeredArtwork.find(iconName);
    }

    artwork(): Dictionary<string> {
        return copyOf(this.registeredArtwork);
    }

    /**
     * A story document keeps its own icon set. One without an icon set gets
     * the icon set the host chose last, never one an earlier story document
     * brought, and an empty one when the host chose none (ADR ICO-7).
     */
    iconSetFor(documentIconSet: IconSet | undefined): IconSet {
        const iconSet = documentIconSet ?? this.chosenIconSet;
        if (!iconSet) {
            return {
                name: "",
                actors: new Dictionary<string>(),
                workObjects: new Dictionary<string>(),
            };
        }
        return copyIconSet(iconSet);
    }

    /**
     * The icon names a reference in a story document may resolve to: the
     * names in the icon set that document gets, and the names the host
     * registered. Never a name that only an earlier story document brought.
     */
    resolvableIconNames(
        documentIconSet: IconSet | undefined,
    ): ReadonlySet<string> {
        return new Set([
            ...this.registeredArtwork.keysArray(),
            ...artworkOf(this.iconSetFor(documentIconSet)).keysArray(),
        ]);
    }

    /** The same registrations, each artwork transformed, such as sanitized. */
    mapArtwork(transform: (artwork: string) => string): HostIconRegistrations {
        const chosenIconSet = this.chosenIconSet;
        return new HostIconRegistrations(
            mapDictionary(this.registeredArtwork, transform),
            chosenIconSet
                ? {
                      name: chosenIconSet.name,
                      actors: mapDictionary(chosenIconSet.actors, transform),
                      workObjects: mapDictionary(
                          chosenIconSet.workObjects,
                          transform,
                      ),
                  }
                : undefined,
        );
    }
}

function copyIconSet(iconSet: IconSet): IconSet {
    return {
        name: iconSet.name,
        actors: copyOf(iconSet.actors),
        workObjects: copyOf(iconSet.workObjects),
    };
}

function copyOf(source: Dictionary<string>): Dictionary<string> {
    return mapDictionary(source, (artwork) => artwork);
}

function mapDictionary(
    source: Dictionary<string>,
    transform: (artwork: string) => string,
): Dictionary<string> {
    const target = new Dictionary<string>();
    source.all().forEach(({ key, value }) => target.set(key, transform(value)));
    return target;
}

/** `Dictionary.set` never overwrites, so a new artwork needs a delete first. */
function replace(
    dictionary: Dictionary<string>,
    iconName: string,
    artwork: string,
): void {
    dictionary.delete(iconName);
    dictionary.set(iconName, artwork);
}

/** Keeps the entry's place, so the chosen icon set keeps its order. */
function refresh(
    dictionary: Dictionary<string>,
    iconName: string,
    artwork: string,
): void {
    const entry = dictionary.all().find(({ key }) => key === iconName);
    if (entry) {
        entry.value = artwork;
    }
}
