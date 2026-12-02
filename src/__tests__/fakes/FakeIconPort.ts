import type {
    IconCategory,
    IconConfiguration,
    IconMap,
    IconSet,
    IconSetData,
} from "../../iconSet/domain/IconTypes";
import type { IconPort } from "../../modeler/domain/ports/IconPort";
import { InjectedFailures, Subscriptions } from "./Subscriptions";

type FakeIconEvents = {
    "icons.changed": (icons: IconSet) => void;
};

/**
 * An in-memory `IconPort` for service specs (ADR TST-5). It keeps an icon
 * set and an icon catalog with the real port's rules: loading replaces the
 * icon set, the catalog keeps every artwork it received, and a new order must
 * be an exact permutation. `icons.changed` is delivered synchronously, not
 * debounced, and only when the icon set changed.
 */
export class FakeIconPort implements IconPort {
    private readonly subscriptions = new Subscriptions<FakeIconEvents>([
        "icons.changed",
    ]);
    private readonly failures = new InjectedFailures<keyof IconPort>();
    private readonly catalog = new Map<string, string>();
    private iconSetName = "";
    private selected: Record<IconCategory, string[]> = {
        actor: [],
        workObject: [],
    };
    private destroyCount = 0;

    /** The next call of `method` throws `error`, once. */
    failNext(method: keyof IconPort, error: unknown): void {
        this.failures.failNext(method, error);
    }

    get destroyed(): boolean {
        return this.destroyCount > 0;
    }

    get destroyCalls(): number {
        return this.destroyCount;
    }

    subscriberCount(event: keyof FakeIconEvents): number {
        return this.subscriptions.count(event);
    }

    loadIcons(icons: Partial<IconSetData>): void {
        this.failures.throwIfArmed("loadIcons");
        this.iconSetName = icons.name ?? this.iconSetName;
        this.selected = {
            actor: this.receive(icons.actors),
            workObject: this.receive(icons.workObjects),
        };
        this.publish();
    }

    addIcon(category: IconCategory, name: string, svg: string): void {
        this.failures.throwIfArmed("addIcon");
        this.catalog.set(name, svg);
        if (!this.selected[category].includes(name)) {
            this.selected[category].push(name);
        }
        this.publish();
    }

    removeIcon(category: IconCategory, name: string): void {
        this.failures.throwIfArmed("removeIcon");
        const names = this.selected[category];
        if (!names.includes(name)) return;
        this.selected[category] = names.filter(
            (selectedName) => selectedName !== name,
        );
        this.publish();
    }

    getIcons(): IconSet {
        this.failures.throwIfArmed("getIcons");
        return this.currentIcons();
    }

    private currentIcons(): IconSet {
        return {
            actors: this.artworkOf(this.selected.actor),
            workObjects: this.artworkOf(this.selected.workObject),
        };
    }

    getIconConfiguration(): IconConfiguration {
        this.failures.throwIfArmed("getIconConfiguration");
        return {
            name: this.iconSetName,
            catalog: Object.fromEntries(this.catalog),
            selected: {
                actor: [...this.selected.actor],
                workObject: [...this.selected.workObject],
            },
            used: { actor: [], workObject: [] },
        };
    }

    setIconOrder(category: IconCategory, names: readonly string[]): void {
        this.failures.throwIfArmed("setIconOrder");
        const current = this.selected[category];
        if (new Set(names).size !== names.length) {
            throw new Error(`Icon order for ${category} contains duplicates`);
        }
        if (
            names.length !== current.length ||
            names.some((name) => !current.includes(name))
        ) {
            throw new Error(
                `Icon order for ${category} must be an exact permutation of the selected names`,
            );
        }
        if (names.every((name, index) => name === current[index])) return;
        this.selected[category] = [...names];
        this.publish();
    }

    hasIcon(category: IconCategory, name: string): boolean {
        this.failures.throwIfArmed("hasIcon");
        return this.selected[category].includes(name);
    }

    onIconsChanged(callback: (icons: IconSet) => void): void {
        this.failures.throwIfArmed("onIconsChanged");
        this.subscriptions.add("icons.changed", callback);
    }

    offIconsChanged(callback: (icons: IconSet) => void): void {
        this.failures.throwIfArmed("offIconsChanged");
        this.subscriptions.remove("icons.changed", callback);
    }

    /** Counted before an armed failure throws: the attempt is what matters. */
    destroy(): void {
        this.destroyCount++;
        this.subscriptions.clear();
        this.failures.throwIfArmed("destroy");
    }

    private receive(icons: IconMap | undefined): string[] {
        const names = Object.keys(icons ?? {});
        names.forEach((name) => this.catalog.set(name, icons![name]));
        return names;
    }

    private artworkOf(names: readonly string[]): IconMap {
        return Object.fromEntries(
            names.map((name) => [name, this.catalog.get(name)!]),
        );
    }

    private publish(): void {
        if (this.destroyed) return;
        this.subscriptions.emit("icons.changed", this.currentIcons());
    }
}
