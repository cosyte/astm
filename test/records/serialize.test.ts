/**
 * Unit tests for the record-layer emit side (`src/records/serialize.ts`): the
 * conservative serializer that is the inverse of `parseAstmRecords`.
 */

import { describe, expect, it } from "vitest";

import {
  AstmSerializeError,
  CANONICAL_DELIMITERS,
  encodeComponent,
  parseAstmRecords,
  serializeAstmRecord,
  serializeAstmRecords,
  results,
} from "../../src/index.js";

/** Assert a value is defined and return it: the lint-clean alternative to a `!` assertion. */
function def<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("expected a defined value");
  return value;
}

describe("encodeComponent", () => {
  it("escapes the escape char first, then the three delimiters, so decode is the exact inverse", () => {
    // a value carrying all four canonical delimiters
    expect(encodeComponent("a&b|c^d\\e", CANONICAL_DELIMITERS)).toBe("a&E&b&F&c&S&d&R&e");
  });

  it("leaves a delimiter-free component untouched", () => {
    expect(encodeComponent("28.6", CANONICAL_DELIMITERS)).toBe("28.6");
  });

  it("refuses a CR/LF in a value: it cannot be escaped and would break framing", () => {
    expect(() => encodeComponent("line1\rline2", CANONICAL_DELIMITERS)).toThrow(AstmSerializeError);
    expect(() => encodeComponent("line1\nline2", CANONICAL_DELIMITERS)).toThrow(AstmSerializeError);
    try {
      encodeComponent("x\ry", CANONICAL_DELIMITERS, 3);
    } catch (err) {
      expect(err).toBeInstanceOf(AstmSerializeError);
      expect((err as AstmSerializeError).code).toBe("ASTM_EMIT_UNENCODABLE_VALUE");
      expect((err as AstmSerializeError).recordIndex).toBe(3);
    }
  });
});

describe("serializeAstmRecord", () => {
  it("emits the header's delimiter declaration LITERALLY, never escaped", () => {
    const msg = parseAstmRecords("H|\\^&|||analyzer^cobas^1|||||host||P\rL|1\r");
    const header = def(msg.records[0]);
    const out = serializeAstmRecord(header);
    expect(out.startsWith("H|\\^&")).toBe(true);
    // The `&` in the declaration is NOT turned into `&E&`.
    expect(out).toContain("H|\\^&|||analyzer^cobas^1|||||host||P");
  });

  it("reproduces an M record byte-identically when it is already in the emit delimiters", () => {
    const msg = parseAstmRecords("H|\\^&\rM|1|QC^LEVEL2^LOT-88|4.21^mmol/L^ACCEPT\rL|1\r");
    const m = def(msg.records.find((r) => r.type === "M"));
    expect(serializeAstmRecord(m)).toBe("M|1|QC^LEVEL2^LOT-88|4.21^mmol/L^ACCEPT");
  });

  it("serializes a multi-repeat field with the repeat delimiter", () => {
    const msg = parseAstmRecords("H|\\^&\rO|1|ACC-42|SPEC-7|^^^687\\^^^688|R\rL|1\r");
    const order = def(msg.records.find((r) => r.type === "O"));
    expect(serializeAstmRecord(order)).toBe("O|1|ACC-42|SPEC-7|^^^687\\^^^688|R");
  });
});

describe("serializeAstmRecords", () => {
  it("round-trips a canonical stream byte-for-byte", () => {
    const raw = "H|\\^&\rP|1|PRAC|LAB\rO|1|ACC\rR|1|^^^687|28.6|U/L|10-40|N||F\rL|1|N\r";
    expect(serializeAstmRecords(parseAstmRecords(raw))).toBe(raw);
  });

  it("re-escapes an embedded component delimiter so it round-trips as one component", () => {
    // The titre 1^40 arrives properly escaped as 1&S&40 and reads as ONE component.
    const raw = "H|\\^&\rR|1|^^^687|1&S&40|titer||N||F\rL|1\r";
    expect(results(parseAstmRecords(raw))[0]?.value).toBe("1^40");
    const out = serializeAstmRecords(parseAstmRecords(raw));
    expect(out).toContain("1&S&40"); // re-escaped, not emitted raw
    expect(results(parseAstmRecords(out))[0]?.value).toBe("1^40");
  });

  it("writes a non-canonical stream back in the set it was read with, by default", () => {
    const raw = "H#~*\\\rR#1#***687#5.0#U/L\rL#1\r";
    expect(serializeAstmRecords(parseAstmRecords(raw))).toBe(raw);
  });

  it("normalizes a non-canonical delimiter set to the canonical H|\\^& on emit", () => {
    // Declared field `#`, repeat `~`, component `*`, escape `\`.
    const raw = "H#~*\\\rR#1#***687#5.0#U/L\rL#1";
    const msg = parseAstmRecords(raw);
    const out = serializeAstmRecords(msg, { normalize: true });
    expect(out.startsWith("H|\\^&")).toBe(true);
    // The result value + its canonical UTID survive normalization.
    expect(out).toContain("R|1|^^^687|5.0|U/L");
    expect(results(parseAstmRecords(out))[0]?.value).toBe("5.0");
  });

  it("accepts a bare record list as well as a message", () => {
    const msg = parseAstmRecords("H|\\^&\rL|1\r");
    expect(serializeAstmRecords(msg.records)).toBe(serializeAstmRecords(msg));
  });
});

describe("serializeAstmRecords: one delimiter set for the whole stream", () => {
  // The regression this locks: a non-canonical message carrying M/S emitted a MIXED-delimiter
  // stream (canonical header, original-delimiter M/S rows), and re-parsing it silently collapsed
  // every field of those rows into one with no warning. On the analyzer/LIS path that is a lost
  // result or a lost specimen identifier with no signal to the caller.
  const raw =
    "H#~*\\###SYNTHETIC-LAB\rP#1#PRAC-1#LAB-1\rM#1#QC*LEVEL2*LOT-88#4.21*mmol/L*ACCEPT\rS#1#CALIB*SLOPE*0.998\rL#1\r";

  it("normalizes M/S to the declared delimiters instead of leaving them mixed", () => {
    const out = serializeAstmRecords(parseAstmRecords(raw), { normalize: true });
    expect(out.startsWith("H|\\^&")).toBe(true);
    // No byte of the source delimiter set survives anywhere in the emitted stream.
    for (const sourceDelimiter of ["#", "~", "*"]) expect(out).not.toContain(sourceDelimiter);
    expect(out).toContain("M|1|QC^LEVEL2^LOT-88|4.21^mmol/L^ACCEPT");
    expect(out).toContain("S|1|CALIB^SLOPE^0.998");
  });

  it("re-parses the emitted stream with EVERY M/S field intact: no silent collapse", () => {
    const before = parseAstmRecords(raw);
    const after = parseAstmRecords(serializeAstmRecords(before));
    for (const type of ["M", "S"] as const) {
      const src = def(before.records.find((r) => r.type === type));
      const rt = def(after.records.find((r) => r.type === type));
      expect(rt.fields.length).toBe(src.fields.length);
      // Compared on decoded component values, not raw bytes: the delimiters legitimately change.
      expect(rt.fields.map((f) => f.repeats)).toStrictEqual(src.fields.map((f) => f.repeats));
    }
  });

  it("still reproduces an already-canonical M byte-for-byte", () => {
    const canonical = "H|\\^&\rM|1|QC^LEVEL2^LOT-88|4.21^mmol/L^ACCEPT\rL|1\r";
    expect(serializeAstmRecords(parseAstmRecords(canonical))).toBe(canonical);
  });

  it("re-encodes a canonical M when an explicit non-canonical set is emitted against", () => {
    const msg = parseAstmRecords("H|\\^&\rM|1|QC^LEVEL2\rL|1\r");
    const out = serializeAstmRecords(msg, {
      field: "#",
      repeat: "~",
      component: "*",
      escape: "\\",
    });
    expect(out).toContain("M#1#QC*LEVEL2");
    // The header declares the set the M row is actually written in.
    expect(out.startsWith("H#~*\\")).toBe(true);
    expect(parseAstmRecords(out).records[1]?.fields.length).toBe(3);
  });
});

describe("serializeAstmRecord: the header follows the model", () => {
  it("reflects an edit to a modeled header field", () => {
    const msg = parseAstmRecords("H|\\^&|||analyzer^cobas^1|||||host||P\rL|1\r");
    const header = def(msg.records[0]);
    const edited = {
      ...header,
      fields: header.fields.map((f, i) =>
        i === 4 ? { raw: "analyzer2", components: ["analyzer2"], repeats: [["analyzer2"]] } : f,
      ),
    };
    const out = serializeAstmRecord(edited);
    expect(out).toContain("|analyzer2|");
    expect(out).not.toContain("cobas");
  });

  it("always declares the delimiters it emits with, never a set taken from the model", () => {
    const msg = parseAstmRecords("H#~*\\###SYNTHETIC-LAB\rL#1\r");
    expect(serializeAstmRecord(def(msg.records[0]), { normalize: true })).toBe(
      "H|\\^&|||SYNTHETIC-LAB",
    );
    // By default a header is written in the set it declared, as it was read.
    expect(serializeAstmRecord(def(msg.records[0]))).toBe("H#~*\\###SYNTHETIC-LAB");
  });

  it("declares the canonical set for a header model that carries no declaration field", () => {
    const msg = parseAstmRecords("H|\\^&|||SYNTHETIC-LAB\rL|1\r");
    const header = def(msg.records[0]);
    expect(serializeAstmRecord({ ...header, fields: header.fields.slice(0, 1) })).toBe("H|\\^&");
  });
});

describe("serializeAstmRecord: a vendor record whose fields no longer match its raw line", () => {
  it("emits from the fields, a missing field as empty, when the field list has a hole", () => {
    const msg = parseAstmRecords("H|\\^&\rM|1|QC^LEVEL2|4.21\rL|1\r");
    const m = def(msg.records[1]);
    // A JavaScript caller can hand back a field list with a hole where the sequence number was.
    const fields = [...m.fields];
    // eslint-disable-next-line @typescript-eslint/no-array-delete
    delete fields[1];
    expect(fields).toHaveLength(m.fields.length);
    // The raw line is reused only when it reads back to the same fields, and it no longer does.
    expect(serializeAstmRecord({ ...m, fields })).toBe("M||QC^LEVEL2|4.21");
    expect(serializeAstmRecord(m)).toBe("M|1|QC^LEVEL2|4.21");
  });
});
