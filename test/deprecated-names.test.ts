/**
 * The names this release renames stay importable under their earlier spelling for one minor
 * release. Each earlier name is the same object as its replacement, so a caller who has not moved
 * yet compares against exactly the codes the parser emits. Delete a case when its earlier name is
 * removed.
 */

import { describe, expect, it } from "vitest";

import {
  ASTM_FATAL_CODES,
  ASTM_WARNING_CODES,
  FATAL_CODES,
  WARNING_CODES,
  type AstmFatalCode,
  type AstmWarningCode,
  type FatalCode,
  type WarningCode,
} from "../src/index.js";

describe("earlier names kept for one minor release", () => {
  it("FATAL_CODES is ASTM_FATAL_CODES", () => {
    expect(FATAL_CODES).toBe(ASTM_FATAL_CODES);
  });

  it("WARNING_CODES is ASTM_WARNING_CODES", () => {
    expect(WARNING_CODES).toBe(ASTM_WARNING_CODES);
  });

  it("the earlier type names accept the same codes", () => {
    const fatal: AstmFatalCode = ASTM_FATAL_CODES.ASTM_RECORD_NO_HEADER;
    const earlierFatal: FatalCode = fatal;
    const warning: AstmWarningCode = ASTM_WARNING_CODES.ASTM_RECORD_UNKNOWN_TYPE;
    const earlierWarning: WarningCode = warning;
    expect([earlierFatal, earlierWarning]).toEqual([
      "ASTM_RECORD_NO_HEADER",
      "ASTM_RECORD_UNKNOWN_TYPE",
    ]);
  });
});
