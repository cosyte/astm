/**
 * The read-back checks faithful emit makes before it reuses text, one condition at a time: a
 * field's text is kept only where it splits and decodes to exactly the repeats and components the
 * field models, a header's line only where it puts the emit set in force and tokenizes to the
 * header's fields, and an `M` or `S` line only where it tokenizes to the record. Most cases below
 * hold text that fails exactly one of those checks, so the text must not be reused; the rest hold
 * text that passes them all, so it must be.
 *
 * The second argument of an emit call is read as a delimiter set when it names any one of the four
 * roles, and a set that cannot be written is refused with the documented typed error.
 *
 * All fixtures are synthetic.
 */

import { describe, expect, it } from "vitest";

import {
  AstmSerializeError,
  parseAstmRecords,
  serializeAstmRecord,
  serializeAstmRecords,
  type AstmField,
  type AstmRecord,
  type Delimiters,
} from "../../src/index.js";

/** A hand-built field: the text it claims to have been read from, and the values it models. */
function field(raw: unknown, repeats: string[][]): AstmField {
  return { raw, components: repeats[0] ?? [""], repeats } as unknown as AstmField;
}

/** `record` with field `index` replaced. */
function withFieldAt(record: AstmRecord, index: number, f: AstmField): AstmRecord {
  return { ...record, fields: record.fields.map((g, i) => (i === index ? f : g)) };
}

/** The record at `index` of a parse, which a test expects to exist. */
function recordAt(raw: string, index: number): AstmRecord {
  const record = parseAstmRecords(raw).records[index];
  if (record === undefined) throw new Error(`expected a record at ${String(index)}`);
  return record;
}

/** The emit error `run` throws. */
function emitError(run: () => unknown): AstmSerializeError {
  try {
    run();
  } catch (err) {
    expect(err).toBeInstanceOf(AstmSerializeError);
    return err as AstmSerializeError;
  }
  return expect.unreachable("expected the emit to be refused");
}

describe("a field's text is reused only where it reads back as the field", () => {
  const msg = parseAstmRecords("H|\\^&\rR|1|^^^687|28.6|U/L\rL|1\r");
  const result = msg.records[1] ?? msg.header;

  /** The result line written with field 4 replaced by `f`. */
  function resultLine(f: AstmField): string {
    const records = msg.records.map((r, i) => (i === 1 ? withFieldAt(result, 4, f) : r));
    return serializeAstmRecords(records).split("\r")[1] ?? "";
  }

  it("re-encodes plain text that holds the field delimiter", () => {
    expect(resultLine(field("mg|dL", [["mg|dL"]]))).toBe("R|1|^^^687|28.6|mg&F&dL");
  });

  it("re-encodes plain text whose field models more than one repeat", () => {
    expect(resultLine(field("mg", [["mg"], ["dL"]]))).toBe("R|1|^^^687|28.6|mg\\dL");
  });

  it("re-encodes plain text whose field models more than one component", () => {
    expect(resultLine(field("mg", [["mg", "dL"]]))).toBe("R|1|^^^687|28.6|mg^dL");
  });

  it("re-encodes split text that holds fewer repeats than the field models", () => {
    expect(resultLine(field("mg^dL", [["mg", "dL"], ["L"]]))).toBe("R|1|^^^687|28.6|mg^dL\\L");
  });

  it("re-encodes split text whose later repeat differs from the field", () => {
    expect(resultLine(field("mg^dL\\L", [["mg", "dL"], ["X"]]))).toBe("R|1|^^^687|28.6|mg^dL\\X");
  });

  it("re-encodes split text that holds fewer components than the field models", () => {
    expect(resultLine(field("mg^dL", [["mg", "dL", "L"]]))).toBe("R|1|^^^687|28.6|mg^dL^L");
  });

  it("re-encodes split text whose later component differs from the field", () => {
    expect(resultLine(field("mg^dL", [["mg", "X"]]))).toBe("R|1|^^^687|28.6|mg^X");
  });
});

describe("a header's line is reused only where it reads back as the header", () => {
  const header = recordAt("H|\\^&|||LAB\rL|1\r", 0);

  it("rebuilds a header whose line tokenizes to fewer fields than it models", () => {
    const edited: AstmRecord = { ...header, fields: [...header.fields, field("X", [["X"]])] };
    expect(serializeAstmRecord(edited)).toBe("H|\\^&|||LAB|X");
  });

  it("rebuilds a header whose field models more repeats than its line holds", () => {
    expect(serializeAstmRecord(withFieldAt(header, 4, field("LAB", [["LAB"], ["X"]])))).toBe(
      "H|\\^&|||LAB\\X",
    );
  });

  it("rebuilds a header whose field models more components than its line holds", () => {
    expect(serializeAstmRecord(withFieldAt(header, 4, field("LAB", [["LAB", "X"]])))).toBe(
      "H|\\^&|||LAB^X",
    );
  });

  it("rebuilds a header whose later repeat or component differs from its line", () => {
    const twoRepeats = recordAt("H|\\^&|||A\\B\rL|1\r", 0);
    expect(serializeAstmRecord(withFieldAt(twoRepeats, 4, field("A\\B", [["A"], ["X"]])))).toBe(
      "H|\\^&|||A\\X",
    );
    const twoComponents = recordAt("H|\\^&|||A^B\rL|1\r", 0);
    expect(serializeAstmRecord(withFieldAt(twoComponents, 4, field("A^B", [["A", "X"]])))).toBe(
      "H|\\^&|||A^X",
    );
  });

  it("rebuilds a bare header in any set that differs from the one it declares in one role", () => {
    const bare = recordAt("H|\\^&\rL|1\r", 0);
    const declared: Delimiters = { field: "|", repeat: "\\", component: "^", escape: "&" };
    const cases: [Delimiters, string][] = [
      [{ ...declared, field: "!" }, "H!\\^&"],
      [{ ...declared, repeat: "~" }, "H|~^&"],
      [{ ...declared, component: "*" }, "H|\\*&"],
      [{ ...declared, escape: "!" }, "H|\\^!"],
    ];
    for (const [delimiters, expected] of cases) {
      expect(serializeAstmRecord(bare, { delimiters })).toBe(expected);
    }
    expect(serializeAstmRecord(bare, { delimiters: declared })).toBe("H|\\^&");
  });

  it("keeps an edited header's reused escape text where its line reads back as a header", () => {
    const quirky = recordAt("H|\\^&|A&B|Y\rL|1\r", 0);
    expect(serializeAstmRecord(quirky)).toBe("H|\\^&|A&B|Y");
    expect(serializeAstmRecord(withFieldAt(quirky, 3, field(undefined, [["Z"]])))).toBe(
      "H|\\^&|A&B|Z",
    );
  });
});

describe("a record's whole line is reused only for M and S", () => {
  it("writes an M or S line that reads back as the record, whatever its field text says", () => {
    for (const letter of ["M", "S"]) {
      const record = recordAt(`H|\\^&\r${letter}|1|A&B\rL|1\r`, 1);
      const stale = withFieldAt(record, 2, field(undefined, [["A&B"]]));
      expect(serializeAstmRecord(stale)).toBe(`${letter}|1|A&B`);
    }
  });

  it("re-encodes an M line whose field models more components than the line holds", () => {
    const record = recordAt("H|\\^&\rM|1|A\rL|1\r", 1);
    expect(serializeAstmRecord(withFieldAt(record, 2, field("A", [["A", "B"]])))).toBe("M|1|A^B");
  });

  it("re-encodes an M line that would read back only if it were tokenized as a header", () => {
    // A header's second field is opaque, so `A^B` there is one value. In an M record it is two
    // components, and the field below models one value holding a `^`.
    const msg = parseAstmRecords("H|\\^&\rM|A^B|X\rL|1\r");
    const record = msg.records[1] ?? msg.header;
    const records = msg.records.map((r, i) =>
      i === 1 ? withFieldAt(record, 1, field("A^B", [["A^B"]])) : r,
    );
    expect(serializeAstmRecords(records).split("\r")[1]).toBe("M|A&S&B|X");
  });
});

describe("a set that cannot be written is refused before anything is", () => {
  it("when kept text would read differently and the read set cannot re-encode it", () => {
    // Repeat and component share `^`. Both fields read back on their own, so nothing is
    // re-encoded until the line, read whole, opens an escape on the kept `&`.
    const msg = parseAstmRecords("H|^^&\rR|1|X&|Y\rL|1\r");
    const result = msg.records[1] ?? msg.header;
    const records = msg.records.map((r, i) =>
      i === 1 ? withFieldAt(result, 3, field("&E&", [["&"]])) : r,
    );
    const err = emitError(() => serializeAstmRecords(records));
    expect(err.code).toBe("ASTM_EMIT_INVALID_DELIMITERS");
    expect(err.recordIndex).toBe(1);
  });

  it("when the second argument names any one role, which makes it a delimiter set", () => {
    const msg = parseAstmRecords("H|\\^&\rL|1\r");
    for (const partial of [{ field: "!" }, { repeat: "~" }, { component: "*" }, { escape: "!" }]) {
      const err = emitError(() => serializeAstmRecords(msg, partial as unknown as Delimiters));
      expect(err.code).toBe("ASTM_EMIT_INVALID_DELIMITERS");
    }
    expect(serializeAstmRecords(msg, {})).toBe("H|\\^&\rL|1\r");
  });
});
