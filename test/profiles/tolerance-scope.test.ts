import { describe, expect, it } from "vitest";

import {
  AstmProfileDefinitionError,
  applyAstmProfile,
  defineAstmProfile,
  unknownEscapeSequence,
  type AstmProfile,
  type AstmRecordWarning,
} from "../../src/index.js";

/**
 * Where a tolerance applies and what a defined profile carries. A tolerance narrowed to a record
 * type or a field index downgrades a warning only at that place, a warning a profile already
 * downgraded passes through untouched, a profile carries only the optional scalars it was given,
 * and a profile's own tolerances are checked before they are merged with its parents'. Every name
 * and reference below is synthetic.
 */

const UNKNOWN_ESCAPE = "ASTM_UNKNOWN_ESCAPE_SEQUENCE";
const RATIONALE = "a synthetic analyzer writes an unknown escape here";

/** A profile tolerating the unknown-escape warning, narrowed by `match` when one is given. */
function tolerating(match?: { recordType?: string; fieldIndex?: number }): AstmProfile {
  return defineAstmProfile({
    name: "synthetic-narrowed",
    tolerate: [
      { code: UNKNOWN_ESCAPE, rationale: RATIONALE, ...(match !== undefined ? { match } : {}) },
    ],
  });
}

const atResultField5 = unknownEscapeSequence({ recordIndex: 3, recordType: "R", fieldIndex: 5 });

describe("a tolerance narrowed to a record type", () => {
  const profile = tolerating({ recordType: "R" });

  it("downgrades the warning in that record type", () => {
    expect(applyAstmProfile(profile, atResultField5).code).toBe("ASTM_PROFILE_QUIRK_APPLIED");
  });

  it("leaves the warning in another record type as it was", () => {
    const inOrder = unknownEscapeSequence({ recordIndex: 2, recordType: "O", fieldIndex: 5 });
    expect(applyAstmProfile(profile, inOrder)).toBe(inOrder);
  });
});

describe("a tolerance narrowed to a field index", () => {
  const profile = tolerating({ fieldIndex: 5 });

  it("downgrades the warning at that field", () => {
    expect(applyAstmProfile(profile, atResultField5).code).toBe("ASTM_PROFILE_QUIRK_APPLIED");
  });
});

describe("a warning already marked expected", () => {
  it("passes through untouched, even where a tolerance would match its code", () => {
    const expected: AstmRecordWarning = { ...atResultField5, expected: true };
    expect(applyAstmProfile(tolerating(), expected)).toBe(expected);
  });
});

describe("a defined profile", () => {
  it("carries no key for an optional scalar it was not given", () => {
    const bare = defineAstmProfile({ name: "synthetic-bare-keys" });
    for (const key of ["description", "transport", "provenance"]) {
      expect(Object.hasOwn(bare, key), key).toBe(false);
    }
  });

  it("refuses an entry of its own that a later duplicate would hide in the merge", () => {
    // The merge keeps the last entry for a code, so only the check before it sees the first.
    expect(() =>
      defineAstmProfile({
        name: "synthetic-duplicate",
        tolerate: [
          { code: UNKNOWN_ESCAPE, rationale: "" },
          { code: UNKNOWN_ESCAPE, rationale: RATIONALE },
        ],
      }),
    ).toThrow(AstmProfileDefinitionError);
  });

  it("names its definition error by its class", () => {
    try {
      defineAstmProfile({ name: "synthetic-bad", transport: "carrier-pigeon" as "raw" });
      expect.unreachable("expected the transport to be refused");
    } catch (err) {
      expect(err).toBeInstanceOf(AstmProfileDefinitionError);
      expect((err as Error).name).toBe("AstmProfileDefinitionError");
    }
  });
});
