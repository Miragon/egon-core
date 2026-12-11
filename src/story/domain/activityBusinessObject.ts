import { BusinessObject } from "./businessObject";
import { Waypoint } from "./waypoint";

export interface ActivityBusinessObject extends BusinessObject {
    /**
     * A story document may leave the field out, record null for no sequence
     * number, or record a number (ADR DOC-1).
     */
    number?: number | null;
    multipleNumberAllowed: boolean;

    waypoints: Waypoint[];

    source: string;
    target: string;
}
