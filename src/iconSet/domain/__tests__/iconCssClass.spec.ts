import { describe, expect, it } from "vitest";

import { iconCssClass } from "../iconCssClass";

/** Icon names are case-sensitive data (ADR ICO-1); their classes too (ADR ARC-12). */
describe("iconCssClass", () => {
    it.each([
        ["Folder", "egon-icon-Folder"],
        ["folder", "egon-icon-folder"],
        ["My.Icon", "egon-icon-My_2e_Icon"],
        ["My_Icon", "egon-icon-My_5f_Icon"],
        ["tool-group", "egon-icon-tool_2d_group"],
        ["2fa", "egon-icon-2fa"],
    ])("gives the icon %j the class %j", (iconName, cssClass) => {
        expect(iconCssClass(iconName)).toBe(cssClass);
    });
});
