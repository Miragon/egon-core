import { describe, expectTypeOf, it } from "vitest";
import {
    DomainPurity,
    Granularity_Goal,
    Granularity_Grain,
    PointInTime,
    type Scope,
} from "../scope";

// The checks run in `yarn typecheck`; at runtime expectTypeOf is a no-op.
describe("Scope", () => {
    it("admits a granularity no enum names, because an import keeps it (ADR DOC-4)", () => {
        expectTypeOf<"pebble-level">().toExtend<Scope["granularity"]>();
        expectTypeOf<string>().toExtend<Scope["granularity"]>();
    });

    it("admits a point in time no enum names, because an import keeps it (ADR DOC-4)", () => {
        expectTypeOf<"was-once">().toExtend<Scope["pointInTime"]>();
        expectTypeOf<string>().toExtend<Scope["pointInTime"]>();
    });

    it("admits a domain purity no enum names, because an import keeps it (ADR DOC-4)", () => {
        expectTypeOf<"hybrid">().toExtend<Scope["domainPurity"]>();
        expectTypeOf<string>().toExtend<Scope["domainPurity"]>();
    });

    it("still admits every enum member", () => {
        expectTypeOf<Granularity_Grain>().toExtend<Scope["granularity"]>();
        expectTypeOf<Granularity_Goal>().toExtend<Scope["granularity"]>();
        expectTypeOf<PointInTime>().toExtend<Scope["pointInTime"]>();
        expectTypeOf<DomainPurity>().toExtend<Scope["domainPurity"]>();
    });

    it("admits neither null nor a number, which an import does not keep (ADR DOC-2)", () => {
        expectTypeOf<null>().not.toExtend<Scope["granularity"]>();
        expectTypeOf<null>().not.toExtend<Scope["pointInTime"]>();
        expectTypeOf<null>().not.toExtend<Scope["domainPurity"]>();
        expectTypeOf<number>().not.toExtend<Scope["granularity"]>();
        expectTypeOf<number>().not.toExtend<Scope["pointInTime"]>();
        expectTypeOf<number>().not.toExtend<Scope["domainPurity"]>();
    });

    it("keeps the enum members in the field types, so editors still offer them", () => {
        expectTypeOf<Scope["granularity"]>().not.toEqualTypeOf<
            string | undefined
        >();
        expectTypeOf<Scope["pointInTime"]>().not.toEqualTypeOf<
            string | undefined
        >();
        expectTypeOf<Scope["domainPurity"]>().not.toEqualTypeOf<
            string | undefined
        >();
    });
});
