import type { BusinessObject } from "../businessObject";

/**
 * Hands the export the element records of the domain story, read afresh from
 * the elements the canvas holds on every call. Each is a copy made by
 * `savedElementRecord`, so the export may write into it without touching the
 * live story. The order carries no meaning: the export sorts the records by
 * id (ADR DOC-1). Implemented in infrastructure and injected as
 * `domainStoryElementRecords`.
 */
export interface ElementRecordsPort {
    elementRecords(): BusinessObject[];
}
