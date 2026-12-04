import { describe, expect, it } from "vitest";

import { Dictionary } from "../../../story/domain/dictionary";
import { artworkOf } from "../iconSetArtwork";

describe("the artwork of an icon set", () => {
    it("holds every actor and work object by icon name, actors first", () => {
        const artwork = artworkOf({
            actors: Dictionary.fromRecord({ Person: "<person/>" }),
            workObjects: Dictionary.fromRecord({ Document: "<document/>" }),
        });

        expect(artwork.keysArray()).toEqual(["Person", "Document"]);
        expect(artwork.toRecord()).toEqual({
            Person: "<person/>",
            Document: "<document/>",
        });
    });

    it("shows the actor's artwork when an actor and a work object share a name", () => {
        const artwork = artworkOf({
            actors: Dictionary.fromRecord({ Both: "<actor/>" }),
            workObjects: Dictionary.fromRecord({ Both: "<work object/>" }),
        });

        expect(artwork.toRecord()).toEqual({ Both: "<actor/>" });
    });

    it("is a new dictionary, so changing it leaves the icon set as it was", () => {
        const actors = Dictionary.fromRecord({ Person: "<person/>" });

        artworkOf({ actors, workObjects: new Dictionary<string>() }).set(
            "Leaked",
            "<leaked/>",
        );

        expect(actors.toRecord()).toEqual({ Person: "<person/>" });
    });
});
