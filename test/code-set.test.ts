import { describe, expect, it } from "vitest";
import { sortedCodeSet } from "@cosyte/test-utils";

import {
  AMBIGUOUS_CODES,
  ASTM_FATAL_CODES,
  ASTM_FRAME_ENCODE_ERROR_CODES,
  ASTM_SERIALIZE_ERROR_CODES,
  FRAME_WARNING_CODES,
  LIVD_WARNING_CODES,
  LTP_WARNING_CODES,
  ASTM_WARNING_CODES,
} from "../src/index.js";

/**
 * The warning/fatal code surface is part of the public contract: a rename or
 * removal is a breaking change. These snapshots turn any such change into a
 * reviewable diff (a deliberate tripwire), and assert the tiers stay disjoint.
 */
describe("stable code surface", () => {
  it("warning codes are stable", () => {
    expect(sortedCodeSet(ASTM_WARNING_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_NONSTANDARD_DELIMITERS",
        "ASTM_RECORD_ALIGNMENT_SHIFTED_COMPONENTS",
        "ASTM_RECORD_ALIGNMENT_SHIFTED_FIELDS",
        "ASTM_RECORD_ALIGNMENT_TRUNCATED_FIELD",
        "ASTM_RECORD_AMBIGUOUS_ESCAPE_ALIGNMENT",
        "ASTM_RECORD_AMBIGUOUS_MESSAGE_KIND",
        "ASTM_RECORD_AMBIGUOUS_VALUE_SPLIT",
        "ASTM_RECORD_DELIMITERS_REDECLARED",
        "ASTM_RECORD_DELIMITER_ROLE_COLLISION",
        "ASTM_RECORD_DELIMITER_SWALLOWED_BY_ESCAPE",
        "ASTM_RECORD_FIELDS_UNSEPARATED",
        "ASTM_RECORD_ORPHAN_COMMENT",
        "ASTM_RECORD_PARTIAL_TIMESTAMP",
        "ASTM_RECORD_UNDEFINED_ABNORMAL_FLAG",
        "ASTM_RECORD_UNDEFINED_RESULT_STATUS",
        "ASTM_RECORD_UNINTERPRETED_QUERY_STATUS",
        "ASTM_RECORD_UNITS_ABSENT",
        "ASTM_RECORD_UNKNOWN_TYPE",
        "ASTM_RECORD_UNPARSEABLE_REFERENCE_RANGE",
        "ASTM_RECORD_UNREADABLE_REDECLARATION",
        "ASTM_UNKNOWN_ESCAPE_SEQUENCE",
        "ASTM_UNPAIRED_ESCAPE_CHARACTER",
        "PROFILE_QUIRK_APPLIED",
      ]
    `);
  });

  it("frame warning codes are stable (the ASTM_FRAME_* registry)", () => {
    expect(sortedCodeSet(FRAME_WARNING_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_FRAME_BAD_CHECKSUM",
        "ASTM_FRAME_OVERSIZE",
        "ASTM_FRAME_SEQUENCE_GAP",
        "ASTM_FRAME_UNTERMINATED",
      ]
    `);
  });

  it("LTP warning codes are stable (the ASTM_LTP_* registry)", () => {
    expect(sortedCodeSet(LTP_WARNING_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_LTP_AMBIGUOUS_TRANSPORT",
        "ASTM_LTP_FRAME_REJECTED",
        "ASTM_LTP_UNEXPECTED_EVENT",
      ]
    `);
  });

  it("LIVD warning codes are stable (the ASTM_LIVD_* registry)", () => {
    expect(sortedCodeSet(LIVD_WARNING_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_LIVD_AMBIGUOUS_MAPPING",
        "ASTM_LIVD_CATALOG_NO_LOINC_VERSION",
        "ASTM_LIVD_UNMAPPED_CODE",
      ]
    `);
  });

  it("ambiguity codes are stable (the ASTM_AMBIGUOUS_* registry)", () => {
    expect(sortedCodeSet(AMBIGUOUS_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_AMBIGUOUS_MULTI_MESSAGE",
        "ASTM_AMBIGUOUS_MULTI_PATIENT",
      ]
    `);
  });

  it("fatal codes are stable (ASTM_EMPTY_INPUT shared across layers)", () => {
    expect(sortedCodeSet(ASTM_FATAL_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_EMPTY_INPUT",
        "ASTM_RECORD_NO_HEADER",
        "ASTM_RECORD_UNDECLARED_DELIMITERS",
      ]
    `);
  });

  it("serialize error codes are stable (the ASTM_EMIT_* registry)", () => {
    expect(sortedCodeSet(ASTM_SERIALIZE_ERROR_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_EMIT_INVALID_DELIMITERS",
        "ASTM_EMIT_TYPE_LETTER_COLLISION",
        "ASTM_EMIT_UNENCODABLE_VALUE",
      ]
    `);
  });

  it("frame encode error codes are stable", () => {
    expect(sortedCodeSet(ASTM_FRAME_ENCODE_ERROR_CODES)).toMatchInlineSnapshot(`
      [
        "ASTM_FRAME_EMPTY_RECORD",
        "ASTM_FRAME_INVALID_START_FRAME_NUMBER",
        "ASTM_FRAME_RESERVED_BYTE",
        "ASTM_FRAME_UNENCODABLE_CHARACTER",
      ]
    `);
  });

  it("every code carries the library prefix", () => {
    const registries = [
      ASTM_WARNING_CODES,
      FRAME_WARNING_CODES,
      LTP_WARNING_CODES,
      LIVD_WARNING_CODES,
      ASTM_FATAL_CODES,
      AMBIGUOUS_CODES,
      ASTM_SERIALIZE_ERROR_CODES,
      ASTM_FRAME_ENCODE_ERROR_CODES,
    ];
    // PROFILE_QUIRK_APPLIED is the one code without the prefix, the name a profile re-badge carries.
    const unprefixed = registries
      .flatMap((r) => Object.values(r))
      .filter((code) => !code.startsWith("ASTM_") && code !== "PROFILE_QUIRK_APPLIED");
    expect(unprefixed).toEqual([]);
  });

  it("keeps each registry key === value", () => {
    for (const [k, v] of Object.entries(ASTM_SERIALIZE_ERROR_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(ASTM_FRAME_ENCODE_ERROR_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(ASTM_WARNING_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(FRAME_WARNING_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(LTP_WARNING_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(LIVD_WARNING_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(ASTM_FATAL_CODES)) expect(k).toBe(v);
    for (const [k, v] of Object.entries(AMBIGUOUS_CODES)) expect(k).toBe(v);
  });

  it("warning and fatal code sets are disjoint (record + frame + LTP + LIVD warnings vs fatals)", () => {
    const warns = new Set<string>([
      ...Object.values(ASTM_WARNING_CODES),
      ...Object.values(FRAME_WARNING_CODES),
      ...Object.values(LTP_WARNING_CODES),
      ...Object.values(LIVD_WARNING_CODES),
    ]);
    for (const f of Object.values(ASTM_FATAL_CODES)) expect(warns.has(f)).toBe(false);
    // The ambiguity codes are thrown, never warned, so they must not collide with either tier.
    for (const a of Object.values(AMBIGUOUS_CODES)) {
      expect(warns.has(a)).toBe(false);
      expect(Object.values(ASTM_FATAL_CODES)).not.toContain(a);
    }
  });
});
