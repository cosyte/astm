import { describe, expect, it } from "vitest";

import { deepFreeze, fieldScalar, type AstmField } from "../../src/index.js";

/**
 * `deepFreeze` stops at an object that is already frozen, and `fieldScalar` reads a field that
 * holds no component at all as no value.
 */

describe("deepFreeze", () => {
  it("freezes what it reaches and stops at an object already frozen", () => {
    const inner = { leaf: [1] };
    const graph = { open: { list: [{ n: 1 }] }, sealed: Object.freeze({ inner }) };
    deepFreeze(graph);
    expect(Object.isFrozen(graph.open.list[0])).toBe(true);
    expect(Object.isFrozen(graph.sealed)).toBe(true);
    expect(Object.isFrozen(inner)).toBe(false);
  });
});

describe("fieldScalar", () => {
  it("is undefined for a field with no component", () => {
    const empty = { raw: "", components: [], repeats: [] } as unknown as AstmField;
    expect(fieldScalar(empty)).toBeUndefined();
  });
});
