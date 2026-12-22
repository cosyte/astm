#!/usr/bin/env tsx
/**
 * `pnpm phi-scan`: the PHI commit gate for `@cosyte/astm`, run on every commit (`--staged`, from
 * the hook `pnpm install` sets up) and over the whole corpus in CI.
 *
 * The scan is the shared engine in `@cosyte/script-utils/phi-scan`. It enumerates the files, reads
 * the bytes git carries beside the working tree, refuses what it cannot read or account for (a
 * symbolic link, a gitlink, an unmerged path, a root that yielded nothing, a target it enumerated
 * and never read), holds the cross-cutting floor (dashed SSNs and email addresses, over the raw
 * bytes and, for a JavaScript or TypeScript source, over its escape-decoded literals too), and
 * prints each finding as a place and a rule, never the text that matched. This repository adds its
 * ASTM field detector (`astmPatientDetector`, below) and its own scope:
 *
 * - `all` mode walks `src/`, `test/`, `scripts/`, and `docs-content/`, and the engine adds every
 *   other tracked file from the bytes git carries. Markdown is documentation, not fixture data, so
 *   it is not swept, except under `docs-content/`: those pages ship in an immutable release asset.
 * - `--staged` reads a staged file under `test/fixtures/`, or a staged `.ts` file under `src/`.
 * - Paths named on the command line are scanned as given (`pnpm phi-scan:examples` names the
 *   example files this way).
 *
 * `scripts/phi-allow-list.txt` declares the synthetic tokens a fixture uses (`NAME`, `DOB`,
 * `EMAILDOMAIN`, and the engine's other tags). `--allow-fixture <path>` withdraws one file and must
 * be logged in `phi-scan-overrides.md`; the engine then refuses the run, since a scan that did not
 * open a file has no clean verdict about it.
 *
 * Exit codes: 0 clean, 1 hits found, 2 the scan was refused or could not run.
 */

import { realpathSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  decodeSourceLiterals,
  isSourceLiteralContainer,
  runPhiScan,
} from "@cosyte/script-utils/phi-scan";
import type { AllowList, PhiDetector, PhiFinding, PhiRule } from "@cosyte/script-utils/phi-scan";

// ---------------------------------------------------------------------------
// The ASTM field detector
// ---------------------------------------------------------------------------

/*
 * The ASTM field detector for the shared PHI scan engine.
 *
 * The engine knows no ASTM, so this plug-in reads the record that concentrates a patient's identity,
 * the `P` record:
 *
 * - `P-6`: the patient name (`Last^First^Middle`). Each component of two or more characters that
 *   is not declared `NAME` is a finding.
 * - `P-7`: the mother's maiden name, read the same way.
 * - `P-8`: the birthdate. A run of four or more digits that is not declared `DOB` is a finding.
 * - `(ssn)`: a dashed SSN shape anywhere in the file, with no allow-list clearing, read over the
 *   text as written and again with its ASTM escapes decoded (`&X2D&`, or a delimiter escape such
 *   as `&F&` where the header declares a hyphen as that delimiter).
 *
 * WHAT COUNTS AS A RECORD. A segment that begins a line. In a source file the detector also reads
 * the escape-decoded text, split on line breaks and on the three quote characters, so a stream
 * written as a string literal (records separated by the two characters backslash and `r`, a literal
 * holding one record, records written as array elements) is read too. A record assembled at run
 * time from variables is not.
 *
 * WHO DECODES. For a JavaScript or TypeScript source whose bytes hold an escape, the engine calls
 * this detector twice: over the bytes, then over its own escape-decoded view. The quote split runs
 * on the decoded view only, never on the bytes, where a literal's trailing `\r` would stay glued
 * to the last name component and read as a name. The detector decodes nothing itself for such a
 * file: decoding the engine's view again would turn an escaped backslash followed by `r` into a
 * record boundary the source never wrote. So it remembers, per path, the view it expects next
 * (`expectedDecodedView`), and reads a call whose text is that view as the decoded one. For `.json`
 * and `.py`, which the engine does not decode, the detector decodes once, in
 * `decodeEmbeddedEscapes`.
 *
 * WHAT IS NOT READ. A practice or lab id, an address, a phone number, and `C`-record free text. A
 * name component of one character, and one still carrying a `${` placeholder. A `P` segment whose
 * second field is not a run of at most six digits, so a shell alternation such as
 * `PREFIXES='A|B|C'` is not read as a patient.
 *
 * The delimiters come from the first `H` record of the line view, never from a quote-split segment:
 * a segment of prose that begins with `H` would otherwise redefine the delimiter set for the whole
 * file. With no header the canonical set applies.
 *
 * A finding names the field and the rule, never the text that matched: the engine accepts no other
 * field.
 */

/** Every place a finding may name. */
const PLACES = ["P-6", "P-7", "P-8", "(ssn)"] as const;

type Place = (typeof PLACES)[number];

/**
 * Source extensions the engine does not decode, whose bytes can still embed a stream as a literal.
 * A closed set, and not every text file: in a `.astm` fixture the backslash is DATA (under `H|\^&`
 * it is the repeat delimiter), so decoding one there would splice a record boundary into a repeat.
 */
const SELF_DECODED_EXTENSIONS = new Set([".json", ".py"]);

/** A quote character opens a record in the source-embedded view. */
const SOURCE_LITERAL_DELIMITERS = /["'`]/;

/** The name fields of a `P` record, by zero-based index after the split on the field delimiter. */
const NAME_FIELDS: readonly (readonly [number, Place])[] = [
  [5, "P-6"],
  [6, "P-7"],
];

interface AstmDelims {
  readonly field: string;
  readonly component: string;
}

/** Read the field and component delimiters from the first `H` record, or the canonical set. */
function readAstmDelims(records: readonly string[]): AstmDelims {
  for (const r of records) {
    if (r.charAt(0) === "H" && r.length >= 5) {
      const field = r.charAt(1);
      const defEnd = r.indexOf(field, 2);
      const def = r.slice(2, defEnd === -1 ? r.length : defEnd);
      if (def.length >= 3) return { field, component: def.charAt(1) };
    }
  }
  return { field: "|", component: "^" };
}

/**
 * Decode the escape sequences a source file uses to embed a record separator, in one left-to-right
 * pass. An escaped backslash is consumed as a pair first, so `\\r` (a backslash and the letter r in
 * the string the source denotes) never becomes a carriage return and invents a record. An
 * unrecognized escape keeps its backslash.
 */
function decodeEmbeddedEscapes(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = text[i + 1];
    if (n === "\\" || n === '"' || n === "'" || n === "`") {
      out += n;
      i += 1;
    } else if (n === "r") {
      out += "\r";
      i += 1;
    } else if (n === "n") {
      out += "\n";
      i += 1;
    } else if (n === "t") {
      out += "\t";
      i += 1;
    } else if (n === "x" && /^[0-9a-fA-F]{2}$/.test(text.slice(i + 2, i + 4))) {
      out += String.fromCharCode(Number.parseInt(text.slice(i + 2, i + 4), 16));
      i += 3;
    } else if (n === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
      out += String.fromCharCode(Number.parseInt(text.slice(i + 2, i + 6), 16));
      i += 5;
    } else {
      out += c;
    }
  }
  return out;
}

/** Read the `P` records of one view and add a finding per undeclared name token or birthdate. */
function scanPatientLoci(
  content: string,
  allow: AllowList,
  add: (place: Place, rule: PhiRule) => void,
  splitOnSourceLiterals: boolean,
): void {
  const lines = content.split(/\r\n|\r|\n/).filter((r) => r.length > 0);
  const d = readAstmDelims(lines);
  const records = splitOnSourceLiterals
    ? [
        ...lines,
        ...content
          .split(SOURCE_LITERAL_DELIMITERS)
          .flatMap((seg) => seg.split(/\r\n|\r|\n/))
          .filter((r) => r.length > 0),
      ]
    : lines;

  for (const record of records) {
    if (record.charAt(0) !== "P") continue;
    const fields = record.split(d.field);
    // The sequence number this package's builder writes as a P record's second field.
    if (!/^\d{0,6}$/.test((fields[1] ?? "").trim())) continue;

    for (const [idx, place] of NAME_FIELDS) {
      for (const token of (fields[idx] ?? "").split(d.component)) {
        const t = token.trim();
        if (t.length < 2 || t.includes("${")) continue;
        if (!allow.names.has(t.toUpperCase())) add(place, "name");
      }
    }

    const dob = (fields[7] ?? "").trim();
    if (/^\d{4,}$/.test(dob) && !allow.dobs.has(dob)) add("P-8", "birth-date");
  }
}

/**
 * An ASTM hex escape: the escape delimiter, `X`, one or more pairs of hex digits, and the same
 * delimiter again (`&X2D&` is a hyphen under the canonical `&`). Any punctuation character is
 * taken as the delimiter, so an escape written under a header that declares another one is read
 * too, whatever header the file holds.
 */
const ASTM_HEX_ESCAPE = /([^\w\s])[Xx]((?:[0-9A-Fa-f]{2})+)\1/g;

/**
 * An ASTM delimiter escape: the escape delimiter, then `F`, `S`, `R`, or `E` (the field,
 * component, repeat, or escape delimiter), then the escape delimiter again. Any punctuation
 * character is taken as the escape delimiter, as above.
 */
const ASTM_DELIMITER_ESCAPE = /([^\w\s])[FSRE]\1/g;

/**
 * The text with every ASTM hex escape replaced by the characters its hex pairs encode. A NUL is
 * dropped, so an escape written with four digits per character (`&X002D&`) gives its character.
 */
function decodeAstmHexEscapes(text: string): string {
  return text.replace(ASTM_HEX_ESCAPE, (_match, _delimiter: string, hex: string) => {
    let out = "";
    for (let i = 0; i < hex.length; i += 2) {
      const code = Number.parseInt(hex.slice(i, i + 2), 16);
      if (code !== 0) out += String.fromCharCode(code);
    }
    return out;
  });
}

/**
 * The text with every ASTM delimiter escape replaced by a hyphen. Which delimiter an escape names
 * depends on the header, and a header may declare a hyphen as any of them, so each is read as a
 * hyphen here. This view only ever adds an SSN shape to look at.
 */
function decodeAstmDelimiterEscapesAsHyphens(text: string): string {
  return text.replace(ASTM_DELIMITER_ESCAPE, "-");
}

const DASHED_SSN = /\b\d{3}-\d{2}-\d{4}\b/g;

/**
 * A dashed SSN shape anywhere in the text, whatever the allow-list declares. The engine's floor
 * clears a dashed value whose digits are declared `ID`; this repository's scanner never cleared a
 * dashed SSN, and this keeps that.
 *
 * ASTM writes a hyphen inside a field as an escape: a hex escape (`&X2D&`), or, when the header
 * declares a hyphen as a delimiter, that delimiter's escape (`&F&`, `&S&`, `&R&`, `&E&`). So the
 * shape is looked for in two views, each with its delimiter escapes read as hyphens: the text as
 * written, and the text with its hex escapes decoded. Reading a delimiter escape as a hyphen puts
 * a non-word character where one already was, so it never hides an SSN the text holds. Decoding
 * a hex escape can: one right before or after a plain SSN can turn into a digit and join it, so
 * the text as written is always read too. The view that holds the most shapes gives the number
 * of findings, so one SSN read in both views is reported once.
 *
 * A caller passes every text it reads the file as (for `.json` and `.py`, the bytes and the view
 * `decodeEmbeddedEscapes` gives), and each is read in both views.
 */
function scanDashedSsn(texts: readonly string[], add: (place: Place, rule: PhiRule) => void): void {
  const views = texts.flatMap((text) => [
    decodeAstmDelimiterEscapesAsHyphens(text),
    decodeAstmDelimiterEscapesAsHyphens(decodeAstmHexEscapes(text)),
  ]);
  let most = 0;
  for (const view of views) most = Math.max(most, [...view.matchAll(DASHED_SSN)].length);
  for (let i = 0; i < most; i += 1) add("(ssn)", "ssn");
}

/**
 * Per path, the decoded view the engine will hand over next for a source whose bytes it decodes.
 * Set on the call over the bytes, and taken on the call over the decoded view.
 */
const expectedDecodedView = new Map<string, string>();

/** The ASTM field detector, as the engine takes it in `detectors`. */
export const astmPatientDetector: PhiDetector = {
  name: "astm-patient",
  places: PLACES,
  detect({ path, text, allow }) {
    const out: PhiFinding[] = [];
    const add = (place: Place, rule: PhiRule): void => {
      out.push({ place, rule });
    };
    if (isSourceLiteralContainer(path)) {
      if (expectedDecodedView.get(path) === text) {
        expectedDecodedView.delete(path);
        scanPatientLoci(text, allow, add, true);
      } else {
        const decoded = decodeSourceLiterals(text);
        // With no escape in the bytes the engine makes no second call, and these bytes are the view.
        scanPatientLoci(text, allow, add, decoded === text);
        if (decoded !== text) expectedDecodedView.set(path, decoded);
      }
    } else {
      scanPatientLoci(text, allow, add, false);
      if (SELF_DECODED_EXTENSIONS.has(extname(path).toLowerCase())) {
        const decoded = decodeEmbeddedEscapes(text);
        scanPatientLoci(decoded, allow, add, true);
        scanDashedSsn([text, decoded], add);
        return out;
      }
    }
    scanDashedSsn([text], add);
    return out;
  },
};

// ---------------------------------------------------------------------------
// The scan
// ---------------------------------------------------------------------------

/** The repository this script belongs to, whatever directory it is run from. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The roots `all` mode walks. */
const SCAN_ROOTS = ["src", "test", "scripts", "docs-content"];

/** The shipped docs bundle, the one place a Markdown file is swept. */
const DOCS_BUNDLE_ROOT = "docs-content/";

/** Whether a swept path is read: everything but Markdown outside the shipped docs bundle. */
function isWalkReadable(relPath: string): boolean {
  const p = relPath.toLowerCase();
  return !p.endsWith(".md") || p.startsWith(DOCS_BUNDLE_ROOT);
}

/** Whether a staged path is one a commit is blocked on. */
function isStagedReadable(relPath: string): boolean {
  return (
    relPath.startsWith("test/fixtures/") || (relPath.startsWith("src/") && relPath.endsWith(".ts"))
  );
}

/**
 * Whether this script is the command, rather than a module that a test or another script imports.
 * The answer is no only when `process.argv[1]` is a file other than this one, as it is in a test
 * runner's worker. A start that names no file, such as standard input or `node --import`, runs it:
 * a scan nobody asked for is seen, and one that did not run would exit 0, which reads as clean.
 */
function invokedAsCommand(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return true;
  try {
    if (!statSync(entry).isFile()) return true;
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return true;
  }
}

if (invokedAsCommand()) {
  process.exit(
    runPhiScan({
      exitCodes: { clean: 0, hits: 1, refuse: 2 },
      repoRoot: REPO_ROOT,
      scanRoots: SCAN_ROOTS,
      isWalkReadable,
      isStagedReadable,
      detectors: [astmPatientDetector],
    }),
  );
}
