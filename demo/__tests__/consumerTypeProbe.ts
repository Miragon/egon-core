import * as Main from "egon-core";
import type {
    ColorPickerProvider,
    DomainStoryDocument,
    DomainStoryTextRendererConfig,
    EgonClientConfig,
    IconPort,
    IconSet,
    IconSetExportConfiguration,
    LabelDictionary,
    ModelerPort,
    ReplayState,
    Scope,
    ViewportData,
    VisualExportOptions,
} from "egon-core";
import * as Collaborative from "egon-core/collaborative";
import type {
    CollaborativeClientOptions,
    CollaborativeExtensions,
} from "egon-core/collaborative";
import * as Document from "egon-core/document";
import type {
    IconSetData,
    StoryDocumentPath,
    StoryDocumentPathStep,
    StoryDocumentRefusalReason,
} from "egon-core/document";
import * as Icons from "egon-core/icons";

// Type-checked only, never run: the package journey compiles it against the
// installed declarations (ADR TST-3). A declaration whose specifier the host
// cannot resolve turns every export behind it into TypeScript's error type,
// silently when the host skips library checks. That type passes the usual
// `0 extends 1 & T` any-test, but like any it is assignable to `symbol`,
// which no egon-core export is, so the check below fails with TS2344 when
// any export of an entry degrades.
type Degraded<M> = {
    [K in keyof M]: [M[K]] extends [symbol] ? K : never;
}[keyof M];
type NoneDegraded<T extends never> = T;

export type MainValues = NoneDegraded<Degraded<typeof Main>>;
export type IconsValues = NoneDegraded<Degraded<typeof Icons>>;
export type DocumentValues = NoneDegraded<Degraded<typeof Document>>;
export type CollaborativeValues = NoneDegraded<Degraded<typeof Collaborative>>;

// A namespace import lists values only, so one type per module that an entry
// re-exports types from stands in for that module.
export type MainTypes = NoneDegraded<
    Degraded<{
        ColorPickerProvider: ColorPickerProvider;
        DomainStoryDocument: DomainStoryDocument;
        DomainStoryTextRendererConfig: DomainStoryTextRendererConfig;
        EgonClientConfig: EgonClientConfig;
        IconPort: IconPort;
        IconSet: IconSet;
        IconSetExportConfiguration: IconSetExportConfiguration;
        LabelDictionary: LabelDictionary;
        ModelerPort: ModelerPort;
        ReplayState: ReplayState;
        Scope: Scope;
        ViewportData: ViewportData;
        VisualExportOptions: VisualExportOptions;
    }>
>;
export type DocumentTypes = NoneDegraded<
    Degraded<{
        IconSetData: IconSetData;
        StoryDocumentPath: StoryDocumentPath;
        StoryDocumentPathStep: StoryDocumentPathStep;
        StoryDocumentRefusalReason: StoryDocumentRefusalReason;
    }>
>;
export type CollaborativeTypes = NoneDegraded<
    Degraded<{
        CollaborativeClientOptions: CollaborativeClientOptions;
        CollaborativeExtensions: CollaborativeExtensions;
    }>
>;
