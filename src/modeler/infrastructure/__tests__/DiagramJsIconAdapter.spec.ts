import {
    describe,
    it,
    expect,
    beforeEach,
    afterEach,
    vi,
    type Mock,
} from "vitest";
import { DiagramJsIconAdapter } from "../DiagramJsIconAdapter";
import {
    IconCategory,
    IconSet,
    IconSetData,
} from "../../../iconSet/domain/IconTypes";
import type Diagram from "diagram-js";
import { ElementTypes } from "../../../story/domain/elementTypes";
import { createRecordingEventBus } from "./helpers/createRecordingEventBus";

function createMockDiagramServices() {
    const mockEventBus = createRecordingEventBus();

    const mockIconDictionaryService = {
        upsertIconForType: vi.fn(
            (_type: ElementTypes, _name: string, svg: string) => svg,
        ),
        unregisterIconForType: vi.fn(),
        addIconsToCss: vi.fn(),
        getIconSetName: vi.fn(() => ""),
    };

    const mockElementRegistry = {
        getAll: vi.fn(() => [] as Record<string, any>[]),
    };

    const mockIconSetImportExportService = {
        createIconSetConfiguration: vi.fn(
            (icons: Partial<IconSetData>) => icons,
        ),
        loadConfiguration: vi.fn(),
        getCurrentConfigurationForExport: vi.fn(() => ({
            actors: {},
            workObjects: {},
        })),
        // Runs the edit; whether it changed the story document is the
        // service's decision, which its own spec covers.
        storyChangedBy: vi.fn((_usedIcons: unknown, edit: () => void) => {
            edit();
            return false;
        }),
    };

    const mockStoryGraph = {
        storyGraph: vi.fn(() => ({
            backgroundId: "root",
            elements: [
                {
                    id: "shape_1",
                    type: "domainStory:actorPerson",
                    label: undefined,
                    containerId: "root",
                    stackIndex: 0,
                    bounds: { x: 0, y: 0, width: 50, height: 50 },
                },
            ],
        })),
    };

    const mockDiagram = {
        get: vi.fn((serviceName: string) => {
            switch (serviceName) {
                case "eventBus":
                    return mockEventBus;
                case "domainStoryIconDictionaryService":
                    return mockIconDictionaryService;
                case "domainStoryIconSetImportExportService":
                    return mockIconSetImportExportService;
                case "elementRegistry":
                    return mockElementRegistry;
                case "domainStoryGraph":
                    return mockStoryGraph;
                default:
                    return {};
            }
        }),
    } as unknown as Diagram;

    return {
        mockDiagram,
        mockEventBus,
        mockIconDictionaryService,
        mockIconSetImportExportService,
        mockElementRegistry,
        mockStoryGraph,
    };
}

describe("DiagramJsIconAdapter", () => {
    let adapter: DiagramJsIconAdapter;
    let mocks: ReturnType<typeof createMockDiagramServices>;

    beforeEach(() => {
        mocks = createMockDiagramServices();
        adapter = new DiagramJsIconAdapter(mocks.mockDiagram);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe("loadIcons", () => {
        it("should create icon set configuration and load it", () => {
            const icons: IconSetData = { actors: { Test: "<svg>test</svg>" } };

            adapter.loadIcons(icons);

            expect(
                mocks.mockIconSetImportExportService.createIconSetConfiguration,
            ).toHaveBeenCalledWith({
                actors: icons.actors,
                workObjects: {},
            });
            expect(
                mocks.mockIconSetImportExportService.loadConfiguration,
            ).toHaveBeenCalledWith({
                name: undefined,
                actors: icons.actors,
                workObjects: {},
            });
        });

        it("should leave out the icon-set name when the host gives none, not fill in the shown story's name", () => {
            // The shown story's name is not the host's choice (ADR ICO-7).
            mocks.mockIconDictionaryService.getIconSetName.mockReturnValue(
                "icons of the shown story",
            );

            adapter.loadIcons({ actors: { Test: "<svg>test</svg>" } });

            expect(
                mocks.mockIconSetImportExportService.loadConfiguration,
            ).toHaveBeenCalledWith(
                expect.objectContaining({ name: undefined }),
            );
        });

        it("should pass an explicit icon-set name through", () => {
            mocks.mockIconDictionaryService.getIconSetName.mockReturnValue(
                "default",
            );

            adapter.loadIcons({ name: "custom", actors: {} });

            expect(
                mocks.mockIconSetImportExportService.loadConfiguration,
            ).toHaveBeenCalledWith(expect.objectContaining({ name: "custom" }));
        });

        it("should fire dst.config.changed event after loading icons", () => {
            const icons: IconSetData = { actors: { Test: "<svg>test</svg>" } };

            adapter.loadIcons(icons);

            expect(mocks.mockEventBus.fire).toHaveBeenCalledWith(
                "dst.config.changed",
                expect.objectContaining({ iconSet: expect.any(Object) }),
            );
        });
    });

    describe("addIcon", () => {
        it("should add actor icon to dictionary service", () => {
            const category: IconCategory = "actor";
            const name = "Robot";
            const svg = "<svg>robot</svg>";

            adapter.addIcon(category, name, svg);

            expect(
                mocks.mockIconDictionaryService.upsertIconForType,
            ).toHaveBeenCalledWith(ElementTypes.ACTOR, name, svg);
        });

        it("should add workObject icon to dictionary service", () => {
            const category: IconCategory = "workObject";
            const name = "Document";
            const svg = "<svg>document</svg>";

            adapter.addIcon(category, name, svg);

            expect(
                mocks.mockIconDictionaryService.upsertIconForType,
            ).toHaveBeenCalledWith(ElementTypes.WORKOBJECT, name, svg);
        });

        it("should add icon to CSS", () => {
            adapter.addIcon("actor", "Test", "<svg>test</svg>");

            expect(
                mocks.mockIconDictionaryService.addIconsToCss,
            ).toHaveBeenCalled();
        });

        it("should fire dst.config.changed event after adding icon", () => {
            adapter.addIcon("actor", "Test", "<svg>test</svg>");

            expect(mocks.mockEventBus.fire).toHaveBeenCalledWith(
                "dst.config.changed",
                expect.objectContaining({ iconSet: expect.any(Object) }),
            );
        });

        it("publishes sanitized CSS, repaints exact live matches across categories, then notifies configuration", () => {
            const sanitized = "<svg>sanitized</svg>";
            mocks.mockIconDictionaryService.upsertIconForType.mockReturnValue(
                sanitized,
            );
            const actor = {
                id: "actor",
                type: ElementTypes.ACTOR + "Shared",
                businessObject: {},
            };
            const nestedObject = {
                id: "nested-object",
                type: ElementTypes.WORKOBJECT + "Shared",
                parent: { id: "group" },
                businessObject: {},
            };
            mocks.mockElementRegistry.getAll.mockReturnValue([
                actor,
                nestedObject,
                {
                    id: "other-name",
                    type: ElementTypes.ACTOR + "SharedExtra",
                    businessObject: {},
                },
                {
                    id: "activity",
                    type: ElementTypes.ACTIVITY,
                    businessObject: {},
                },
                {
                    id: "actor-label",
                    type: ElementTypes.ACTOR + "Shared",
                    labelTarget: actor,
                    businessObject: {},
                },
            ]);

            adapter.addIcon("actor", "Shared", "<svg>unsafe</svg>");

            const cssDictionary =
                mocks.mockIconDictionaryService.addIconsToCss.mock.calls[0][0];
            expect(cssDictionary.toRecord()).toEqual({ Shared: sanitized });
            expect(mocks.mockEventBus.fire).toHaveBeenNthCalledWith(
                1,
                "elements.changed",
                { elements: [actor, nestedObject] },
            );
            expect(mocks.mockEventBus.fire).toHaveBeenNthCalledWith(
                2,
                "dst.config.changed",
                expect.objectContaining({ iconSet: expect.any(Object) }),
            );
            expect(
                mocks.mockIconDictionaryService.upsertIconForType.mock
                    .invocationCallOrder[0],
            ).toBeLessThan(
                mocks.mockIconDictionaryService.addIconsToCss.mock
                    .invocationCallOrder[0],
            );
            expect(
                mocks.mockIconDictionaryService.addIconsToCss.mock
                    .invocationCallOrder[0],
            ).toBeLessThan(mocks.mockEventBus.fire.mock.invocationCallOrder[0]);
        });

        it("skips elements.changed when no live shape uses the name", () => {
            mocks.mockElementRegistry.getAll.mockReturnValue([
                {
                    id: "unrelated",
                    type: ElementTypes.ACTOR + "Other",
                    businessObject: {},
                },
            ]);

            adapter.addIcon("actor", "Shared", "<svg/>");

            expect(
                mocks.mockEventBus.fire.mock.calls.map(([event]) => event),
            ).toEqual(["dst.config.changed"]);
        });

        it("uses the active diagram after a promotion, which an import makes only when it takes the swap or its last fallback (ADR ARC-8)", () => {
            const first = createMockDiagramServices();
            const promoted = createMockDiagramServices();
            let active = first.mockDiagram;
            const owner = {
                getActiveDiagram: vi.fn(() => active),
                onSessionChanged: vi.fn(() => vi.fn()),
            };
            const followingAdapter = new DiagramJsIconAdapter(owner as any);

            active = promoted.mockDiagram;
            followingAdapter.addIcon("actor", "Current", "<svg/>");

            expect(
                first.mockIconDictionaryService.upsertIconForType,
            ).not.toHaveBeenCalled();
            expect(
                promoted.mockIconDictionaryService.upsertIconForType,
            ).toHaveBeenCalledWith(ElementTypes.ACTOR, "Current", "<svg/>");
            expect(promoted.mockElementRegistry.getAll).toHaveBeenCalledTimes(
                1,
            );
        });
    });

    describe("removeIcon", () => {
        it("should remove actor icon from dictionary service", () => {
            adapter.removeIcon("actor", "Robot");

            expect(
                mocks.mockIconDictionaryService.unregisterIconForType,
            ).toHaveBeenCalledWith(ElementTypes.ACTOR, "Robot");
        });

        it("should remove workObject icon from dictionary service", () => {
            adapter.removeIcon("workObject", "Document");

            expect(
                mocks.mockIconDictionaryService.unregisterIconForType,
            ).toHaveBeenCalledWith(ElementTypes.WORKOBJECT, "Document");
        });

        it("should fire dst.config.changed event after removing icon", () => {
            adapter.removeIcon("actor", "Test");

            expect(mocks.mockEventBus.fire).toHaveBeenCalledWith(
                "dst.config.changed",
                expect.objectContaining({ iconSet: expect.any(Object) }),
            );
        });
    });

    describe("icon-set edits that change the story document (ADR ICO-6)", () => {
        const EDITS: Record<string, (adapter: DiagramJsIconAdapter) => void> = {
            loadIcons: (iconAdapter) =>
                iconAdapter.loadIcons({ actors: { Boss: "<svg/>" } }),
            addIcon: (iconAdapter) =>
                iconAdapter.addIcon("actor", "Boss", "<svg/>"),
            removeIcon: (iconAdapter) =>
                iconAdapter.removeIcon("actor", "Boss"),
            setIconOrder: (iconAdapter) =>
                iconAdapter.setIconOrder("actor", ["Boss", "Person"]),
        };

        function storyChanges(changed: boolean) {
            mocks.mockIconSetImportExportService.storyChangedBy.mockImplementation(
                (_usedIcons: unknown, edit: () => void) => {
                    edit();
                    return changed;
                },
            );
        }

        beforeEach(() => {
            Object.assign(mocks.mockIconDictionaryService, {
                setIconOrder: vi.fn(() => true),
            });
        });

        it.each(Object.entries(EDITS))(
            "%s fires dst.iconSet.edited after dst.config.changed when the story document changed",
            (_name, edit) => {
                storyChanges(true);

                edit(adapter);

                expect(
                    mocks.mockEventBus.fire.mock.calls
                        .map(([event]) => event)
                        .filter((event) => event !== "elements.changed"),
                ).toEqual(["dst.config.changed", "dst.iconSet.edited"]);
            },
        );

        it.each(Object.entries(EDITS))(
            "%s fires no dst.iconSet.edited when the story document stayed the same",
            (_name, edit) => {
                storyChanges(false);

                edit(adapter);

                expect(
                    mocks.mockEventBus.fire.mock.calls.map(([event]) => event),
                ).not.toContain("dst.iconSet.edited");
            },
        );

        it("setUpIcons fires dst.config.changed but no dst.iconSet.edited, even for icons that differ, because they set up the editor session", () => {
            storyChanges(true);

            adapter.setUpIcons({ actors: { Boss: "<svg/>" } });

            expect(
                mocks.mockEventBus.fire.mock.calls.map(([event]) => event),
            ).toEqual(["dst.config.changed"]);
        });

        it("setIconOrder to the current order fires no dst.config.changed", () => {
            Object.assign(mocks.mockIconDictionaryService, {
                setIconOrder: vi.fn(() => false),
            });

            adapter.setIconOrder("actor", ["Person"]);

            expect(mocks.mockEventBus.fire).not.toHaveBeenCalled();
        });
    });

    describe("getIcons", () => {
        it("should return icons from IconSetImportExportService", () => {
            const expectedIcons: IconSet = {
                actors: { Existing: "<svg>existing</svg>" },
                workObjects: { Report: "<svg>report</svg>" },
            };
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(expectedIcons);

            const result = adapter.getIcons();

            expect(result).toEqual(expectedIcons);
        });

        it("should return empty IconSet when service returns undefined", () => {
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(undefined);

            const result = adapter.getIcons();

            expect(result).toEqual({ actors: {}, workObjects: {} });
        });
    });

    describe("hasIcon", () => {
        it("should return true when actor icon exists", () => {
            const existingIcons: IconSet = {
                actors: { Present: "<svg>p</svg>" },
                workObjects: {},
            };
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(existingIcons);

            expect(adapter.hasIcon("actor", "Present")).toBe(true);
        });

        it("should return false when actor icon does not exist", () => {
            const existingIcons: IconSet = { actors: {}, workObjects: {} };
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(existingIcons);

            expect(adapter.hasIcon("actor", "Missing")).toBe(false);
        });

        it("should return true when workObject icon exists", () => {
            const existingIcons: IconSet = {
                actors: {},
                workObjects: { Document: "<svg>d</svg>" },
            };
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(existingIcons);

            expect(adapter.hasIcon("workObject", "Document")).toBe(true);
        });

        it.each(["toString", "constructor", "hasOwnProperty", "__proto__"])(
            "reports no icon named %s while no icon set is loaded",
            (name) => {
                (
                    mocks.mockIconSetImportExportService
                        .getCurrentConfigurationForExport as Mock
                ).mockReturnValue(undefined);

                expect(adapter.hasIcon("actor", name)).toBe(false);
                expect(adapter.hasIcon("workObject", name)).toBe(false);
            },
        );

        it("reports no icon named toString beside the icons of a loaded set", () => {
            const existingIcons: IconSet = {
                actors: { Present: "<svg>p</svg>" },
                workObjects: { Document: "<svg>d</svg>" },
            };
            (
                mocks.mockIconSetImportExportService
                    .getCurrentConfigurationForExport as Mock
            ).mockReturnValue(existingIcons);

            expect(adapter.hasIcon("actor", "toString")).toBe(false);
            expect(adapter.hasIcon("workObject", "toString")).toBe(false);
        });
    });

    describe("icons.changed subscriptions (ADR API-2)", () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        function changeIconsAndWaitOutTheWindow() {
            adapter.removeIcon("actor", "Test");
            vi.runAllTimers();
        }

        it("delivers nothing after offIconsChanged, even mid-window", () => {
            const iconsChanged = vi.fn();
            adapter.onIconsChanged(iconsChanged);
            adapter.onIconsChanged(iconsChanged);
            changeIconsAndWaitOutTheWindow();
            expect(iconsChanged).toHaveBeenCalledTimes(1);

            adapter.removeIcon("actor", "Test");
            adapter.offIconsChanged(iconsChanged);
            vi.runAllTimers();

            expect(iconsChanged).toHaveBeenCalledTimes(1);
            expect(mocks.mockEventBus.listenerCount()).toBe(0);
        });

        it("delivers nothing after destroy", () => {
            const iconsChanged = vi.fn();
            adapter.onIconsChanged(iconsChanged);

            adapter.destroy();
            changeIconsAndWaitOutTheWindow();

            expect(iconsChanged).not.toHaveBeenCalled();
        });

        describe("on a session drawn again in place (ADR ARC-8)", () => {
            function followingOwner() {
                type Change = {
                    previous: { eventBus: unknown };
                    current: { eventBus: unknown };
                };
                const changeListeners: ((change: Change) => void)[] = [];
                const stopFollowingSession = vi.fn();
                const owner = {
                    getActiveDiagram: () => mocks.mockDiagram,
                    onSessionChanged: vi.fn(
                        (listener: (change: Change) => void) => {
                            changeListeners.push(listener);
                            return stopFollowingSession;
                        },
                    ),
                };
                const followingAdapter = new DiagramJsIconAdapter(owner as any);
                const session = { eventBus: mocks.mockEventBus };
                const drawAgainInPlace = () =>
                    changeListeners.forEach((listener) =>
                        listener({ previous: session, current: session }),
                    );
                return {
                    followingAdapter,
                    drawAgainInPlace,
                    stopFollowingSession,
                };
            }

            it("drops the delivery still pending for the document before, and delivers later changes", () => {
                const { followingAdapter, drawAgainInPlace } = followingOwner();
                const iconsChanged = vi.fn();
                followingAdapter.onIconsChanged(iconsChanged);

                followingAdapter.removeIcon("actor", "Test");
                drawAgainInPlace();
                vi.runAllTimers();
                expect(iconsChanged).not.toHaveBeenCalled();

                followingAdapter.removeIcon("actor", "Test");
                vi.runAllTimers();
                expect(iconsChanged).toHaveBeenCalledTimes(1);
            });

            it("stops following the live session once destroyed", () => {
                const { followingAdapter, stopFollowingSession } =
                    followingOwner();

                followingAdapter.destroy();

                expect(stopFollowingSession).toHaveBeenCalledTimes(1);
            });
        });
    });
});
