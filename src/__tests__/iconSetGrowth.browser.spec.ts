import { anIconSet } from "./builders/largeStories";
import { describeCanvasGrowth, growthCase } from "./growth/canvasGrowth";
import { HostIconRegistrations } from "../iconSet/domain/HostIconRegistrations";
import type { IconDictionaryService } from "../iconSet/service/IconDictionaryService";
import { Dictionary } from "../story/domain/dictionary";

/**
 * Restoring what the host registered writes the icon stylesheet once per
 * import, so it scales with the size of the icon set (ADR ARC-11). Browser
 * tier, because it fills the icon stylesheet of a live client (ADR TST-2).
 */
describeCanvasGrowth("a pass over the icon set", (clients) => [
    growthCase({
        name: "restoring host registrations into the icon stylesheet",
        build: async (size) => ({
            icons: (
                await clients.showing(0, () => [])
            ).services.get<IconDictionaryService>(
                "domainStoryIconDictionaryService",
            ),
            registrations: HostIconRegistrations.none().withChosenIconSet({
                actors: Dictionary.fromRecord(anIconSet(size).actors),
                workObjects: new Dictionary<string>(),
            }),
        }),
        pass: ({ icons, registrations }) =>
            icons.restoreHostRegistrations(registrations),
    }),
]);
