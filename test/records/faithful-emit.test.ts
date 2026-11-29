/**
 * Emit is faithful by default: serializing a parsed message gives back what was read, and
 * `{ normalize: true }` is the spec-clean rewrite. These cases pin what "what was read" covers and
 * where it stops: each record keeps the delimiter set it was read with and each field the text it
 * was read from wherever that text still reads back, an edited field is re-encoded, a line whose
 * reused text would read differently beside an edit falls back to a re-encoded record, and a record
 * terminator is always written as `CR`.
 *
 * All fixtures are synthetic.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  AstmSerializeError,
  CANONICAL_DELIMITERS,
  parseAstmRecords,
  parseFramedAstm,
  serializeAstmRecord,
  serializeAstmRecords,
  serializeFramedAstm,
  type AstmRecord,
  type Delimiters,
} from "../../src/index.js";

const FIXTURES = join(import.meta.dirname, "..", "fixtures");

/** What a reader keeps of a stream: every non-empty line, each closed with a `CR`. */
function asRead(raw: string): string {
  return raw
    .split(/\r\n|\r|\n/u)
    .filter((line) => line.length > 0)
    .map((line) => `${line}\r`)
    .join("");
}

/** A record with one field replaced by a single decoded value, its text as read left stale. */
function withField(record: AstmRecord, index: number, value: string): AstmRecord {
  return {
    ...record,
    fields: record.fields.map((f, i) =>
      i === index ? { ...f, components: [value], repeats: [[value]] } : f,
    ),
  };
}

/** The decoded value tree of every record. */
function trees(records: readonly AstmRecord[]): string[][][][] {
  return records.map((r) => r.fields.map((f) => f.repeats.map((rep) => [...rep])));
}

const VENDOR = "H#~*\\###SYNTHETIC-LAB\rP#1#PRAC-1#LAB-1\rR#1#***687#5.0#U/L\rL#1\r";

describe("a parsed message is written back as it was read", () => {
  it("for every fixture", () => {
    const names = readdirSync(FIXTURES).filter((name) => name.endsWith(".astm"));
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) {
      const raw = readFileSync(join(FIXTURES, name), "latin1");
      expect(serializeAstmRecords(parseAstmRecords(raw)), name).toBe(asRead(raw));
    }
  });

  it("in a non-canonical set, with each header's set kept for the records after it", () => {
    expect(serializeAstmRecords(parseAstmRecords(VENDOR))).toBe(VENDOR);
    const twoSets = "H|\\^&\rR|1|^^^687|28.6\rL|1\r" + VENDOR;
    expect(serializeAstmRecords(parseAstmRecords(twoSets))).toBe(twoSets);
  });

  it("keeping a quirk the reader tolerated rather than rewriting it", () => {
    const raw = "H|\\^&\rP|1||LAB-0001||O&BRIEN^JANE\rL|1\r";
    expect(parseAstmRecords(raw).warnings.map((w) => w.code)).toEqual([
      "ASTM_UNPAIRED_ESCAPE_CHARACTER",
    ]);
    expect(serializeAstmRecords(parseAstmRecords(raw))).toBe(raw);
    expect(serializeAstmRecords(parseAstmRecords(raw), { normalize: true })).toContain("O&E&BRIEN");
  });

  it("keeping a header that could not declare a set, which reads back the same way", () => {
    const raw = "H|\\^&|||sender\rL|1|N\rH|\rR|1|^^^688|99.9|mmol/L||H||F\rL|1|N\r";
    expect(serializeAstmRecords(parseAstmRecords(raw))).toBe(raw);
  });

  it("closing every record with CR, whatever terminator it arrived with", () => {
    const raw = "H|\\^&\r\nP|1\nR|1|^^^687|28.6\r\n\r\nL|1";
    expect(serializeAstmRecords(parseAstmRecords(raw))).toBe("H|\\^&\rP|1\rR|1|^^^687|28.6\rL|1\r");
  });

  it("and framed the same way", () => {
    const framed = serializeFramedAstm(parseAstmRecords(VENDOR));
    expect(serializeAstmRecords(parseFramedAstm(framed).message)).toBe(VENDOR);
    const normalized = serializeFramedAstm(parseAstmRecords(VENDOR), { normalize: true });
    expect(serializeAstmRecords(parseFramedAstm(normalized).message)).toBe(
      serializeAstmRecords(parseAstmRecords(VENDOR), { normalize: true }),
    );
  });
});

describe("a change to the model is written as the change", () => {
  it("re-encodes an edited field and keeps the others as read", () => {
    const msg = parseAstmRecords("H|\\^&\rP|1||LAB-0001||O&BRIEN^JANE\rR|1|^^^687|28.6\rL|1\r");
    const result = msg.records[2];
    if (result === undefined) throw new Error("expected a result record");
    const records = msg.records.map((r, i) => (i === 2 ? withField(result, 3, "1^40") : r));
    const out = serializeAstmRecords(records);
    expect(out).toBe("H|\\^&\rP|1||LAB-0001||O&BRIEN^JANE\rR|1|^^^687|1&S&40\rL|1\r");
    expect(trees(parseAstmRecords(out).records)).toEqual(trees(records));
  });

  it("re-encodes the whole record when kept text would read differently beside the edit", () => {
    // `X&` is read as a literal, and `&` is written `&E&`. Side by side, `X&|&E&` would open
    // an escape sequence on the kept `&` that swallows the field delimiter.
    const msg = parseAstmRecords("H|\\^&\rR|1|X&|Y|Z\rL|1\r");
    const result = msg.records[1];
    if (result === undefined) throw new Error("expected a result record");
    const records = msg.records.map((r, i) => (i === 1 ? withField(result, 3, "&") : r));
    const out = serializeAstmRecords(records);
    expect(out.split("\r")[1]).toBe("R|1|X&E&|&E&|Z");
    expect(trees(parseAstmRecords(out).records)).toEqual(trees(records));
  });

  it("refuses to re-encode in a read set that cannot be written, and keeps it when nothing is", () => {
    // Repeat and component share `^`, which a reader accepts and a writer cannot reverse.
    const raw = "H|^^&\rR|1|A^B|C\rL|1\r";
    const msg = parseAstmRecords(raw);
    expect(serializeAstmRecords(msg)).toBe(raw);
    const result = msg.records[1];
    if (result === undefined) throw new Error("expected a result record");
    const records = msg.records.map((r, i) => (i === 1 ? withField(result, 3, "D") : r));
    try {
      serializeAstmRecords(records);
      expect.unreachable("expected the read set to be refused");
    } catch (err) {
      expect(err).toBeInstanceOf(AstmSerializeError);
      expect((err as AstmSerializeError).code).toBe("ASTM_EMIT_INVALID_DELIMITERS");
    }
  });
});

describe("the options", () => {
  const msg = parseAstmRecords(VENDOR);
  const pipe: Delimiters = { field: "!", repeat: "~", component: "*", escape: "\\" };

  it("normalize writes the canonical set, re-encoded", () => {
    expect(serializeAstmRecords(msg, { normalize: true })).toBe(
      "H|\\^&|||SYNTHETIC-LAB\rP|1|PRAC-1|LAB-1\rR|1|^^^687|5.0|U/L\rL|1\r",
    );
  });

  it("delimiters names the set to write in, keeping field text that reads back in it", () => {
    expect(serializeAstmRecords(msg, { delimiters: pipe })).toBe(
      "H!~*\\!!!SYNTHETIC-LAB\rP!1!PRAC-1!LAB-1\rR!1!***687!5.0!U/L\rL!1\r",
    );
    expect(serializeAstmRecords(msg, { delimiters: pipe, normalize: true })).toBe(
      serializeAstmRecords(msg, pipe),
    );
  });

  it("checks a set passed as delimiters before writing anything", () => {
    const bad: Delimiters = { ...CANONICAL_DELIMITERS, repeat: "^" };
    for (const emit of [
      (): unknown => serializeAstmRecords(msg, { delimiters: bad }),
      (): unknown => serializeAstmRecord(msg.header, { delimiters: bad }),
    ]) {
      try {
        emit();
        expect.unreachable("expected the set to be refused");
      } catch (err) {
        expect((err as AstmSerializeError).code).toBe("ASTM_EMIT_INVALID_DELIMITERS");
      }
    }
  });

  it("keeps the earlier form, a delimiter set as the second argument, as a normalize to it", () => {
    const canonical = serializeAstmRecords(msg, CANONICAL_DELIMITERS);
    expect(canonical).toBe(serializeAstmRecords(msg, { normalize: true }));
    const header = msg.records[0];
    if (header === undefined) throw new Error("expected a header");
    expect(serializeAstmRecord(header, CANONICAL_DELIMITERS)).toBe("H|\\^&|||SYNTHETIC-LAB");
  });

  it("writes a lone header in its own set and any other lone record in the canonical set", () => {
    const [header, patient] = msg.records;
    if (header === undefined || patient === undefined) throw new Error("expected two records");
    expect(serializeAstmRecord(header)).toBe("H#~*\\###SYNTHETIC-LAB");
    expect(serializeAstmRecord(patient)).toBe("P|1|PRAC-1|LAB-1");
    expect(serializeAstmRecord(patient, { delimiters: pipe })).toBe("P!1!PRAC-1!LAB-1");
  });

  it("writes records listed before any header in the canonical set", () => {
    expect(serializeAstmRecords(msg.records.slice(1))).toBe(
      "P|1|PRAC-1|LAB-1\rR|1|^^^687|5.0|U/L\rL|1\r",
    );
  });
});

describe("text a hand-built model carries is reused only where it reads back", () => {
  const msg = parseAstmRecords("H|\\^&|||LAB\rR|1|^^^687|28.6|U/L\rL|1\r");
  const header = msg.header;
  const result: AstmRecord = msg.records[1] ?? msg.header;

  /** The result record with field 4 replaced by a hand-built field. */
  function withRawField(raw: unknown, repeats: string[][]): AstmRecord[] {
    const field: unknown = { raw, components: repeats[0] ?? [""], repeats };
    const edited: AstmRecord = {
      ...result,
      fields: result.fields.map((f, i) => (i === 4 ? (field as typeof f) : f)),
    };
    return msg.records.map((r, i) => (i === 1 ? edited : r));
  }

  it("re-encodes a field whose text is missing, or carries a record terminator", () => {
    expect(serializeAstmRecords(withRawField(undefined, [["mg"]])).split("\r")[1]).toBe(
      "R|1|^^^687|28.6|mg",
    );
    expect(serializeAstmRecords(withRawField("m\rg", [["mg"]])).split("\r")[1]).toBe(
      "R|1|^^^687|28.6|mg",
    );
  });

  it("re-encodes a field whose text would split into two fields", () => {
    expect(serializeAstmRecords(withRawField("A^B|C", [["A", "B|C"]])).split("\r")[1]).toBe(
      "R|1|^^^687|28.6|A^B&F&C",
    );
  });

  it("rebuilds a header whose line is missing or carries a record terminator", () => {
    for (const rawLine of [undefined, "H|\\^&|||LAB\nX"]) {
      const edited = { ...header, rawLine } as unknown as AstmRecord;
      expect(serializeAstmRecord(edited)).toBe("H|\\^&|||LAB");
    }
  });

  it("rebuilds a header whose fields no longer match its line, re-encoding the edit", () => {
    const edited: AstmRecord = {
      ...header,
      fields: header.fields.map((f, i) =>
        i === 4 ? { ...f, components: ["A"], repeats: [["A"], ["B"]] } : f,
      ),
    };
    expect(serializeAstmRecord(edited)).toBe("H|\\^&|||A\\B");
  });

  it("re-encodes a whole header when kept text would read differently beside the edit", () => {
    const quirky = parseAstmRecords("H|\\^&|X&|Y|Z\rL|1\r").records[0];
    if (quirky === undefined) throw new Error("expected a header");
    const edited = withField(quirky, 3, "&");
    expect(serializeAstmRecord(edited)).toBe("H|\\^&|X&E&|&E&|Z");
    expect(
      parseAstmRecords(`${serializeAstmRecord(edited)}\r`).records[0]?.fields[2]?.repeats,
    ).toEqual([["X&"]]);
  });

  it("passes the record emit options through the framed write", () => {
    const pipe: Delimiters = { field: "!", repeat: "~", component: "*", escape: "\\" };
    const framed = serializeFramedAstm(msg, { delimiters: pipe, startFrameNumber: 1 });
    expect(parseFramedAstm(framed).message.delimiters).toEqual(pipe);
  });
});
