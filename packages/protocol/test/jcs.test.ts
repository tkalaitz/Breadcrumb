import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalize } from "../src";

describe("canonicalize (RFC 8785)", () => {
  it("sorts keys and omits whitespace", () => {
    expect(canonicalize({ b: 1, a: [true, null, "x"], c: { z: 0, y: -0 } })).toBe('{"a":[true,null,"x"],"b":1,"c":{"y":0,"z":0}}');
  });

  it("omits undefined properties, like JSON.stringify", () => {
    expect(canonicalize({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it("rejects values JSON cannot represent", () => {
    expect(() => canonicalize({ a: Number.NaN })).toThrow();
    expect(() => canonicalize([undefined])).toThrow();
  });

  it("is independent of key order and survives a JSON round trip", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const roundTripped = JSON.parse(JSON.stringify(value));
        expect(canonicalize(roundTripped)).toBe(canonicalize(value));
        expect(JSON.parse(canonicalize(value))).toEqual(roundTripped);
      }),
    );
  });
});
