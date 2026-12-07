/**
 * The importer decides when to show a file's version, not how it renders.
 * Implemented in infrastructure and injected as `domainStoryVersionBanner`.
 */
export interface VersionBannerPort {
    show(version: string): void;

    /**
     * Hides the version a session showed; a session that showed none stays
     * as it is.
     */
    hide(): void;
}
