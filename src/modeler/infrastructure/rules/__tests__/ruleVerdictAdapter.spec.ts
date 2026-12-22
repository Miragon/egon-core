import { describe, expect, it } from "vitest";
import { ElementType } from "../../../../story/domain/elementTypes";
import {
    ALLOWED,
    DENIED,
    allowedAs,
    ignored,
    noOpinion,
} from "../../../../story/domain/ruleVerdict";
import { toRuleResult } from "../ruleVerdictAdapter";

/**
 * `noOpinion` (`undefined`, defer) and `ignored` (`null`, skip) must stay
 * distinct. No rule answers `ignored` today, so this is its only guard.
 */

describe("toRuleResult", () => {
    it("maps a bare allowance to true", () => {
        expect(toRuleResult(ALLOWED)).toBe(true);
    });

    it("maps a typed allowance to diagram-js connection attributes", () => {
        expect(toRuleResult(allowedAs(ElementType.ACTIVITY))).toEqual({
            type: ElementType.ACTIVITY,
        });
        expect(toRuleResult(allowedAs(ElementType.ANNOTATION_LINK))).toEqual({
            type: ElementType.ANNOTATION_LINK,
        });
    });

    it("maps a denial to false", () => {
        expect(toRuleResult(DENIED)).toBe(false);
    });

    it("maps a deferral to undefined, never to false", () => {
        expect(toRuleResult(noOpinion("noHoverTarget"))).toBeUndefined();
        expect(toRuleResult(noOpinion("noShapesSelected"))).toBeUndefined();
    });

    it("maps an ignored interaction to null, which is not undefined", () => {
        expect(toRuleResult(ignored("missingElement"))).toBeNull();
        expect(toRuleResult(ignored("labelOwnedByAnotherElement"))).toBeNull();
    });

    it("keeps null and undefined distinct across the two deferring kinds", () => {
        expect(toRuleResult(ignored("missingElement"))).not.toBe(
            toRuleResult(noOpinion("noHoverTarget")),
        );
    });
});
