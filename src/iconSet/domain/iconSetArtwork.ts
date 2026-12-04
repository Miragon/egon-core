import { Dictionary } from "../../story/domain/dictionary";
import type { IconSet } from "../../story/domain/iconSet";

/**
 * The artwork of an icon set by icon name. An actor wins over a work object
 * of the same name, because artwork is shared by name (ADR ICO-3, ICO-4).
 */
export function artworkOf(
    iconSet: Pick<IconSet, "actors" | "workObjects">,
): Dictionary<string> {
    const artwork = new Dictionary<string>();
    // `Dictionary.set` keeps the first value, so the actors go in first.
    artwork.appendDict(iconSet.actors);
    artwork.appendDict(iconSet.workObjects);
    return artwork;
}
