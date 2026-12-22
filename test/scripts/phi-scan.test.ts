/**
 * Tests for `scripts/phi-scan.ts`: the shared PHI scan engine from `@cosyte/script-utils`, run with
 * this repository's ASTM field detector and its own scope.
 *
 * The engine's own suite covers what the engine owns: enumeration, the union with the bytes git
 * carries, symbolic links, gitlinks, unmerged paths, the completeness refusals, and the report's
 * shape. This file covers what this repository owns:
 *
 * - every rule of `astmPatientDetector`, called directly, with its allow-list clearing and its
 *   bounds;
 * - the views a stream is read through: a wire file, a source literal the engine decodes, a JSON
 *   string the detector decodes itself, and the cases where decoding would invent a record;
 * - the command end to end: its exit codes, its report naming a place and a rule and never a
 *   matched value, its `--staged` scope, its sweep scope, and the repository it scans.
 *
 * Every violator value below is composed, never written as one literal, because this file is
 * inside the corpus the scan reads: one written literal would be a finding in every run. The
 * name tokens, the birthdate, and the email address are plainly invented, and the name tokens and
 * the birthdate are deliberately NOT declared in `scripts/phi-allow-list.txt`.
 *
 * SECURITY: every subprocess call uses spawnSync with array args. No exec, no shell-form.
 */

import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { decodeSourceLiterals, isSourceLiteralContainer } from "@cosyte/script-utils/phi-scan";
import type { AllowList, PhiFinding } from "@cosyte/script-utils/phi-scan";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { astmPatientDetector } from "../../scripts/phi-scan.js";
import { TSX_COMMAND, TSX_PREFIX } from "../_helpers/runtime.js";

/** The manifest of a throwaway repository: it declares the engine the scanner imports. */
const FIXTURE_MANIFEST = `${JSON.stringify({
  name: "phi-scan-fixture",
  private: true,
  type: "module",
  devDependencies: { "@cosyte/script-utils": "*" },
})}\n`;

const REPO_ROOT = process.cwd();
const SCANNER_PATH = join(REPO_ROOT, "scripts", "phi-scan.ts");

const SSN = ["123", "45", "6789"].join("-");
/** The same SSN with each dash written as the ASTM hex escape for a hyphen (`X2D` between `&`s). */
const ESCAPED_SSN = ["123", "45", "6789"].join("&" + "X2D&");
const NON_TEST_EMAIL = "zorblax.quibbit@" + "invented-clinic.org";
const UNDECLARED_SURNAME = "ZOR" + "BLAX";
const UNDECLARED_GIVEN = "QUIB" + "BIT";
const UNDECLARED_MAIDEN = "FEN" + "WOBBLE";
const UNDECLARED_DOB = "9999" + "1231";
const UNDECLARED_TWO_CHARACTER = "Z" + "Q";

/** A finding as the command prints it: the place, then the engine's sentence for the rule. */
const NAME_REASON = "person name not declared synthetic in the allow-list, detector astm-patient";
const NAME_HIT = `segment=P-6 (${NAME_REASON})`;
const MAIDEN_HIT = `segment=P-7 (${NAME_REASON})`;
const DOB_HIT =
  "segment=P-8 (date of birth not declared synthetic in the allow-list, detector astm-patient)";
/** A finding of the shared floor, which also names the line the text is on. */
const ssnHitOn = (line: number): string =>
  `segment=(ssn) line ${String(line)} (dashed SSN pattern)`;
const SSN_GUARD_HIT =
  "segment=(ssn) (Social Security number not declared synthetic in the allow-list, " +
  "detector astm-patient)";
const emailHitOn = (line: number): string =>
  `segment=(email) line ${String(line)} (email with non-test domain)`;

const HEADER = "H|\\^&";
const RECORD_TEXT = `P|1||LAB-0001||${UNDECLARED_SURNAME}^${UNDECLARED_GIVEN}||${UNDECLARED_DOB}|F`;

// ---------------------------------------------------------------------------
// The detector, called directly
// ---------------------------------------------------------------------------

interface Declared {
  readonly names?: readonly string[];
  readonly dobs?: readonly string[];
  readonly ids?: readonly string[];
}

/** An allow-list holding only what a case declares. */
function allowList(declared: Declared = {}): AllowList {
  return {
    names: new Set((declared.names ?? []).map((n) => n.toUpperCase())),
    dobs: new Set(declared.dobs ?? []),
    ids: new Set((declared.ids ?? []).map((i) => i.toUpperCase())),
    emailDomains: new Set(),
    addresses: new Set(),
    cities: new Set(),
    zips: new Set(),
    phones: new Set(),
    emails: new Set(),
    fileEmails: new Map(),
    personNames: new Set(),
    personNamePrefixes: new Set(),
    dates: new Set(),
  };
}

/** The detector's findings for one view of one file, as `place rule` strings, sorted. */
function detect(path: string, text: string, declared: Declared = {}): string[] {
  const findings: readonly PhiFinding[] = astmPatientDetector.detect({
    path,
    text,
    bytes: Buffer.from(text, "utf8"),
    allow: allowList(declared),
  });
  return findings.map((f) => `${f.place} ${f.rule}`).sort();
}

describe("the ASTM field detector: the P record", () => {
  it("finds each undeclared name token in P-6", () => {
    const stream = `${HEADER}\r${RECORD_TEXT}\rL|1\r`;
    expect(detect("test/fixtures/a.astm", stream, { dobs: [UNDECLARED_DOB] })).toEqual([
      "P-6 name",
      "P-6 name",
    ]);
  });

  it("finds an undeclared mother's maiden name in P-7", () => {
    const stream = `${HEADER}\rP|1|A|B||DOE^JANE^Q|${UNDECLARED_MAIDEN}|20200101|F\r`;
    const declared = { names: ["DOE", "JANE", "Q"], dobs: ["20200101"] };
    expect(detect("test/fixtures/a.astm", stream, declared)).toEqual(["P-7 name"]);
  });

  it("finds an undeclared birthdate in P-8", () => {
    const stream = `${HEADER}\rP|1|A|B||DOE^JANE||${UNDECLARED_DOB}|F\r`;
    expect(detect("test/fixtures/a.astm", stream, { names: ["DOE", "JANE"] })).toEqual([
      "P-8 birth-date",
    ]);
  });

  it("clears every token and the birthdate the allow-list declares", () => {
    const stream = `${HEADER}\r${RECORD_TEXT}\r`;
    const declared = { names: [UNDECLARED_SURNAME, UNDECLARED_GIVEN], dobs: [UNDECLARED_DOB] };
    expect(detect("test/fixtures/a.astm", stream, declared)).toEqual([]);
  });

  it("reads the delimiters the header declares", () => {
    const stream = `H#~*!\rP#1#A#B##${UNDECLARED_SURNAME}*${UNDECLARED_GIVEN}##20200101#F\r`;
    expect(detect("test/fixtures/a.astm", stream, { dobs: ["20200101"] })).toEqual([
      "P-6 name",
      "P-6 name",
    ]);
  });

  it("reads nothing from a stream with no P record", () => {
    expect(
      detect("test/fixtures/a.astm", `${HEADER}\rO|1|ACC\rR|1|^^^687|28.6|U/L\rL|1\r`),
    ).toEqual([]);
  });

  it("does not read a one-character component or one holding a template placeholder", () => {
    const stream = `${HEADER}\rP|1|A|B||X^\${surname}^Y||20200101|F\r`;
    expect(detect("test/fixtures/a.astm", stream, { dobs: ["20200101"] })).toEqual([]);
  });

  it("reads a two-character component, the shortest it reads", () => {
    const stream = `${HEADER}\rP|1|A|B||${UNDECLARED_TWO_CHARACTER}^JANE||20200101|F\r`;
    expect(detect("test/fixtures/a.astm", stream, { names: ["JANE"], dobs: ["20200101"] })).toEqual(
      ["P-6 name"],
    );
  });

  it("does not read a line that starts with P but has no sequence number", () => {
    const line = `PREFIXES|ALPHA|BRAVO|CHARLIE||${UNDECLARED_SURNAME}^${UNDECLARED_GIVEN}||${UNDECLARED_DOB}\n`;
    expect(detect("scripts/prefixes.sh", line)).toEqual([]);
  });

  it("finds a dashed SSN anywhere, even one whose digits the allow-list declares as an ID", () => {
    const text = `ref ${SSN}\n`;
    expect(detect("test/fixtures/a.txt", text)).toEqual(["(ssn) ssn"]);
    expect(detect("test/fixtures/a.txt", text, { ids: [SSN, SSN.replace(/-/g, "")] })).toEqual([
      "(ssn) ssn",
    ]);
  });

  it("finds a dashed SSN whose dashes are written as ASTM hex escapes", () => {
    expect(detect("test/fixtures/a.astm", `${HEADER}\rC|1|L|${ESCAPED_SSN}|G\r`)).toEqual([
      "(ssn) ssn",
    ]);
    // With the escape delimiter the header declares, and with the digits escaped as well.
    const bang = ESCAPED_SSN.replaceAll("&", "!");
    expect(detect("test/fixtures/b.astm", `H|\\^!\rC|1|L|${bang}|G\r`)).toEqual(["(ssn) ssn"]);
    const digits = "&" + "X3132332D34352D36373839&";
    expect(detect("test/fixtures/c.astm", `${HEADER}\rC|1|L|${digits}|G\r`)).toEqual(["(ssn) ssn"]);
  });

  it("reads a hex escape written with a lowercase x", () => {
    const lower = ["123", "45", "6789"].join("&" + "x2d&");
    expect(detect("test/fixtures/a.astm", `${HEADER}\rC|1|L|${lower}|G\r`)).toEqual(["(ssn) ssn"]);
  });

  it("still reads the text as written where decoding joins an escape to a plain SSN", () => {
    // Decoded, the escape before the SSN becomes a digit and the shape is lost: only the text as
    // written holds it.
    const joined = "&" + "X31&" + SSN;
    expect(detect("test/fixtures/a.astm", `${HEADER}\rC|1|L|${joined}|G\r`)).toEqual(["(ssn) ssn"]);
  });

  it("finds an SSN whose dashes are a delimiter the header declares, written as its escape", () => {
    const [area, group, serial] = ["123", "45", "6789"];
    // The dash is the field delimiter, the component delimiter, the repeat delimiter, and the
    // escape character in turn, and each is written as the escape the package's codec decodes.
    const cases = [
      `H-\\^&\rC-1-L-${area}&F&${group}&F&${serial}-G\r`,
      `H|\\-&\rC|1|L|${area}&S&${group}&S&${serial}|G\r`,
      `H|-^&\rC|1|L|${area}&R&${group}&R&${serial}|G\r`,
      `H|\\^-\rC|1|L|${area}-E-${group}-E-${serial}|G\r`,
    ];
    for (const stream of cases) {
      expect(detect("test/fixtures/a.astm", stream), stream).toContain("(ssn) ssn");
    }
  });

  it("reads hex and delimiter escapes together, and a delimiter escape beside a joining one", () => {
    const [area, group, serial] = ["123", "45", "6789"];
    const header = "H-\\^&";
    // One dash a hex escape, the other the field delimiter's escape.
    const mixed = `${header}\rC-1-L-${area}&X2D&${group}&F&${serial}-G\r`;
    expect(detect("test/fixtures/a.astm", mixed)).toEqual(["(ssn) ssn"]);
    // Decoded, the hex escape in front joins the SSN, so only the text as written holds it.
    const joined = `${header}\rC-1-L-&X31&${area}&F&${group}&F&${serial}-G\r`;
    expect(detect("test/fixtures/a.astm", joined)).toEqual(["(ssn) ssn"]);
  });

  it("reads a hex escape written with four digits per character", () => {
    const wide = ["123", "45", "6789"].join("&" + "X002D&");
    expect(detect("test/fixtures/a.astm", `${HEADER}\rC|1|L|${wide}|G\r`)).toEqual(["(ssn) ssn"]);
  });

  it("finds no SSN in an escape that decodes to something else", () => {
    const notSsn = ["123", "45", "6789"].join("&" + "X2B&");
    expect(detect("test/fixtures/a.astm", `${HEADER}\rC|1|L|${notSsn}|G\r`)).toEqual([]);
  });

  it("returns only a place and a rule in each finding", () => {
    const findings = astmPatientDetector.detect({
      path: "test/fixtures/a.astm",
      text: `${HEADER}\r${RECORD_TEXT}\r${SSN}\r`,
      bytes: Buffer.alloc(0),
      allow: allowList(),
    });
    expect(findings.length).toBeGreaterThan(0);
    for (const f of findings) expect(Object.keys(f).sort()).toEqual(["place", "rule"]);
  });
});

/**
 * The detector's findings for a file as the engine reads it: over the bytes, then, for a
 * JavaScript or TypeScript source whose bytes hold an escape, over the engine's decoded view.
 * Each distinct finding once, sorted.
 */
function detectAsEngine(path: string, source: string, declared: Declared = {}): string[] {
  const found = new Set(detect(path, source, declared));
  const decoded = decodeSourceLiterals(source);
  if (isSourceLiteralContainer(path) && decoded !== source) {
    for (const f of detect(path, decoded, declared)) found.add(f);
  }
  return [...found].sort();
}

describe("the ASTM field detector: a stream written in source", () => {
  const STREAM_SOURCE = `export const stream = "H|\\\\^&\\r${RECORD_TEXT}\\rL|1|N\\r";\n`;

  it("reads a TypeScript stream through the view the engine decodes", () => {
    // Over the bytes alone the records are separated by a backslash and an `r`: no record starts.
    expect(detect("test/stream-bytes.test.ts", STREAM_SOURCE)).toEqual([]);
    // With the engine's decoded view after it, the records are separate and the patient is read.
    expect(detectAsEngine("test/stream.test.ts", STREAM_SOURCE)).toEqual([
      "P-6 name",
      "P-8 birth-date",
    ]);
  });

  it("reads a single-record literal and records written as array elements", () => {
    expect(detectAsEngine("src/single.ts", `export const r = "${RECORD_TEXT}";\n`)).toEqual([
      "P-6 name",
      "P-8 birth-date",
    ]);
    const joined = `export const s = ["H|\\\\^&", "${RECORD_TEXT}", "L|1|N"].join("\\r");\n`;
    expect(detectAsEngine("src/joined.ts", joined)).toEqual(["P-6 name", "P-8 birth-date"]);
  });

  it("reads no name glued to a literal's trailing escape in the bytes", () => {
    // Split on quotes over the bytes, `PATIENT\\r` would be a name component nobody declared.
    // Composed, so this file's own decoded view holds no such glued component.
    const glued = "P|1||||SYNTHETIC^" + "PATIENT\\r";
    const source = `export const r = ["H|\\\\^&\\r", "${glued}"];\n`;
    const declared = { names: ["SYNTHETIC", "PATIENT"] };
    expect(detectAsEngine("test/glued.test.ts", source, declared)).toEqual([]);
  });

  it("decodes a JSON string itself, since the engine decodes only JavaScript and TypeScript", () => {
    const json = `{ "stream": "H|\\\\^&\\r${RECORD_TEXT}\\r" }\n`;
    expect(detectAsEngine("test/fixtures/a.json", json)).toEqual(["P-6 name", "P-8 birth-date"]);
  });

  it("finds an SSN in a JSON or Python string whose dashes are escaped", () => {
    const escaped = ["123", "45", "6789"].join("\\" + "u002d");
    expect(detectAsEngine("test/fixtures/a.json", `{"v":"${escaped}"}\n`)).toEqual(["(ssn) ssn"]);
    const hexed = ["123", "45", "6789"].join("\\" + "x2d");
    expect(detectAsEngine("scripts/a.py", `v = "${hexed}"\n`)).toEqual(["(ssn) ssn"]);
  });

  it("invents no record from an escaped backslash followed by r", () => {
    // The source spells a backslash and the letter r, not a record boundary. Decoding the engine's
    // decoded view a second time would make one.
    const source = `export const notAStream = "value\\\\r${RECORD_TEXT}";\n`;
    expect(detectAsEngine("src/not-a-stream.ts", source)).toEqual([]);
    const json = `{ "v": "value\\\\r${RECORD_TEXT}" }\n`;
    expect(detectAsEngine("test/fixtures/not-a-stream.json", json)).toEqual([]);
  });

  it("does not decode wire data, where the backslash is the repeat delimiter", () => {
    const bytes = `${HEADER}\rR|1|^^^687|28.6\\r${RECORD_TEXT}|U/L\rL|1|N\r`;
    expect(detectAsEngine("test/fixtures/repeats.astm", bytes)).toEqual([]);
  });

  it("never takes the delimiters from a quote-split segment of prose", () => {
    const source = `const note = "Hello, delimiters";\nexport const s = "${RECORD_TEXT}";\n`;
    expect(detectAsEngine("src/prose.ts", source)).toContain("P-6 name");
  });
});

// ---------------------------------------------------------------------------
// The command
// ---------------------------------------------------------------------------

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

function runScanner(scanner: string, args: readonly string[], cwd: string): RunResult {
  const r = spawnSync(TSX_COMMAND, [...TSX_PREFIX, scanner, ...args], {
    cwd,
    encoding: "utf8",
    shell: false,
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

let dir = "";
const repos: string[] = [];

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "astm-phi-scan-")));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const r of repos) rmSync(r, { recursive: true, force: true });
});

/** Write one file outside the repository and scan it by path. */
function scanFile(name: string, content: string): RunResult {
  const path = join(dir, name);
  writeFileSync(path, content);
  return runScanner(SCANNER_PATH, [path], REPO_ROOT);
}

function git(cwd: string, args: readonly string[]): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", shell: false });
  if ((r.status ?? -1) !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
}

/**
 * A throwaway git repository with a copy of the scanner, this repository's allow-list, a file in
 * each scan root, and this repository's installed packages linked in, so the copy runs as it does
 * here. Nothing is written into this repository.
 */
function makeRepo(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "astm-phi-scan-repo-")));
  repos.push(root);
  for (const d of ["scripts", "src", "test", "docs-content"]) mkdirSync(join(root, d));
  copyFileSync(
    join(REPO_ROOT, "scripts", "phi-allow-list.txt"),
    join(root, "scripts", "phi-allow-list.txt"),
  );
  copyFileSync(SCANNER_PATH, join(root, "scripts", "phi-scan.ts"));
  symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"), "junction");
  writeFileSync(join(root, ".gitignore"), "node_modules\n");
  // Deno resolves a bare import only from a package the nearest manifest declares.
  writeFileSync(join(root, "package.json"), FIXTURE_MANIFEST);
  writeFileSync(join(root, "src", "ordinary.ts"), "export const answer = 42;\n");
  writeFileSync(join(root, "test", "ordinary.test.ts"), "export const cases = 1;\n");
  writeFileSync(join(root, "docs-content", "intro.md"), "# Intro\n\nOrdinary prose.\n");
  git(root, ["init", "-q", "."]);
  git(root, ["add", "."]);
  return root;
}

function runIn(root: string, args: readonly string[]): RunResult {
  return runScanner(join(root, "scripts", "phi-scan.ts"), args, root);
}

const VIOLATOR_STREAM =
  [
    HEADER,
    `P|1|A|B||${UNDECLARED_SURNAME}^${UNDECLARED_GIVEN}^Q|${UNDECLARED_MAIDEN}|${UNDECLARED_DOB}|F`,
    `C|1|L|${SSN}|G`,
    `C|2|L|${NON_TEST_EMAIL}|G`,
    "L|1",
  ].join("\r") + "\r";

describe("the command: exit codes and the floor", () => {
  it("exits 1 on a dashed SSN, naming the floor and the detector", () => {
    const r = scanFile("ssn.txt", `ref ${SSN} on file\n`);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain(ssnHitOn(1));
    expect(r.stderr).toContain(SSN_GUARD_HIT);
  });

  it("exits 1 on a dashed SSN written with ASTM escapes, naming the detector", () => {
    const r = scanFile("escaped-ssn.astm", `${HEADER}\rC|1|L|${ESCAPED_SSN}|G\rL|1\r`);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain(SSN_GUARD_HIT);
    expect(r.stdout + r.stderr).not.toContain(ESCAPED_SSN);
  });

  it("exits 1 on an email at a domain the allow-list does not declare", () => {
    const r = scanFile("email.txt", `contact ${NON_TEST_EMAIL}\n`);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain(emailHitOn(1));
  });

  it("exits 0 on a clean file and on an email at a declared test domain", () => {
    expect(scanFile("clean.txt", "ordinary text\n").code).toBe(0);
    const r = scanFile("reserved.txt", "reach us at hello@example.com\n");
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/OK: no hits/);
  });

  it("exits 1 on each P-record rule, and 0 on a record the allow-list declares", () => {
    const r = scanFile("violator.astm", VIOLATOR_STREAM);
    expect(r.code, r.stderr).toBe(1);
    for (const line of [NAME_HIT, MAIDEN_HIT, DOB_HIT]) expect(r.stderr).toContain(line);
    // DOE, JANE, Q and 20200101 are declared in scripts/phi-allow-list.txt.
    expect(scanFile("declared.astm", `${HEADER}\rP|1|A|B||DOE^JANE^Q||20200101|F\r`).code).toBe(0);
  });

  it("refuses --allow-fixture for a path the override log does not list (exit 2)", () => {
    const path = join(dir, "override-me.txt");
    writeFileSync(path, "nothing to see\n");
    const r = runScanner(SCANNER_PATH, ["--allow-fixture", path], REPO_ROOT);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/phi-scan-overrides\.md/);
  });
});

describe("the command: a finding names the place and the rule, never the matched text", () => {
  const FLAGGED = [UNDECLARED_SURNAME, UNDECLARED_GIVEN, UNDECLARED_MAIDEN, UNDECLARED_DOB, SSN];

  it("prints none of the tokens it flagged, on stdout or stderr, on any route", () => {
    const root = makeRepo();
    mkdirSync(join(root, "test", "fixtures"));
    writeFileSync(join(root, "test", "fixtures", "violator.astm"), VIOLATOR_STREAM);
    git(root, ["add", "test/fixtures/violator.astm"]);

    for (const args of [[], ["--staged"], ["test/fixtures/violator.astm"]]) {
      const label = `route: ${args.length === 0 ? "all" : args.join(" ")}`;
      const r = runIn(root, args);
      expect(r.code, `${label}: ${r.stderr}`).toBe(1);
      expect(r.stderr, label).toContain("[phi-scan] HIT: test/fixtures/violator.astm");
      for (const line of [NAME_HIT, MAIDEN_HIT, DOB_HIT, ssnHitOn(3), emailHitOn(4)]) {
        expect(r.stderr, label).toContain(line);
      }
      const output = r.stdout + r.stderr;
      for (const token of [...FLAGGED, NON_TEST_EMAIL]) expect(output, label).not.toContain(token);
    }
  });
});

describe("the command: scope", () => {
  it("blocks a commit on a staged fixture and a staged source file, and on nothing else", () => {
    const root = makeRepo();
    mkdirSync(join(root, "test", "fixtures"));
    writeFileSync(join(root, "test", "fixtures", "a.astm"), VIOLATOR_STREAM);
    writeFileSync(join(root, "src", "b.ts"), `export const s = "${RECORD_TEXT}";\n`);
    writeFileSync(join(root, "scripts", "c.txt"), VIOLATOR_STREAM);
    git(root, ["add", "."]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain("[phi-scan] HIT: test/fixtures/a.astm");
    expect(r.stderr).toContain("[phi-scan] HIT: src/b.ts");
    expect(r.stderr).not.toContain("scripts/c.txt");
  });

  it("sweeps a docs-content page and every other tracked file, and no Markdown elsewhere", () => {
    const root = makeRepo();
    writeFileSync(join(root, "docs-content", "page.md"), `# Page\n\n${VIOLATOR_STREAM}`);
    mkdirSync(join(root, "test", "notes"));
    writeFileSync(join(root, "test", "notes", "notes.md"), VIOLATOR_STREAM);
    mkdirSync(join(root, "other"));
    writeFileSync(join(root, "other", "data.txt"), `ref ${SSN}\n`);
    git(root, ["add", "."]);

    const r = runIn(root, []);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain("[phi-scan] HIT: docs-content/page.md");
    expect(r.stderr).toContain("other/data.txt");
    expect(r.stderr).not.toContain("test/notes/notes.md");
  });

  it("walks docs-content itself, so a page git does not track yet is read", () => {
    const root = makeRepo();
    // Written after the index was filled: only the walk of the docs-content root can open it.
    writeFileSync(join(root, "docs-content", "untracked.md"), `# Page\n\n${VIOLATOR_STREAM}`);

    const r = runIn(root, []);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain("[phi-scan] HIT: docs-content/untracked.md");
  });

  it("scans the repository it belongs to, whatever directory it is run from", () => {
    const elsewhere = makeRepo();
    writeFileSync(join(elsewhere, "src", "violator.ts"), `export const s = "${RECORD_TEXT}";\n`);
    git(elsewhere, ["add", "."]);

    // This repository's scanner, started from that tree, reads this repository.
    const r = runScanner(SCANNER_PATH, [], elsewhere);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr).not.toContain("[phi-scan] HIT:");
    // The copy that lives in that tree reads that tree, so the zero above is about which tree.
    expect(runIn(elsewhere, []).code).toBe(1);
  });
});

describe("phi-scan: a start that names no script file still scans", { timeout: 60_000 }, () => {
  // The script asks `process.argv[1]` whether it is the command. In each start below that names no
  // file, so the answer has to be yes: a no exits 0 with nothing scanned, which reads as clean.
  const startRoots: string[] = [];

  afterAll(() => {
    for (const root of startRoots) rmSync(root, { recursive: true, force: true });
  });

  /** Start tsx with `args` in a repository that holds this scanner, its engine and one violator. */
  function startOverViolator(
    args: readonly string[],
    input = "",
  ): { code: number | null; stdout: string; stderr: string } {
    const root = mkdtempSync(join(realpathSync(tmpdir()), "phi-scan-start-"));
    startRoots.push(root);
    // A folder with the script's name, which `scripts/phi-scan` then names in place of the script.
    for (const folder of ["scripts/phi-scan", "src", "test/fixtures", "docs-content"]) {
      mkdirSync(join(root, folder), { recursive: true });
    }
    for (const name of ["package.json", "scripts/phi-scan.ts", "scripts/phi-allow-list.txt"]) {
      copyFileSync(join(process.cwd(), name), join(root, name));
    }
    symlinkSync(join(process.cwd(), "node_modules"), join(root, "node_modules"), "junction");
    const files = {
      ".gitignore": "node_modules\n",
      "README.md": "# Placeholder\n",
      "docs-content/page.md": "# Placeholder\n",
      "src/ordinary.ts": "export const answer = 42;\n",
      "test/fixtures/ordinary.txt": "placeholder\n",
      "test/importer.ts": 'import "../scripts/phi-scan.ts";\n',
      "test/violator.ts": `export const id = "${["123", "45", "6789"].join("-")}";\n`,
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    for (const step of [
      ["init", "-q"],
      ["add", "."],
      [...identity, "-c", "commit.gpgsign=false", "commit", "-qm", "base"],
    ]) {
      const done = spawnSync("git", step, { cwd: root, encoding: "utf8" });
      expect(done.status, done.stderr).toBe(0);
    }
    const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const run = spawnSync(process.execPath, [tsx, ...args], {
      cwd: root,
      encoding: "utf8",
      input,
      timeout: 30_000,
    });
    return { code: run.status, stdout: run.stdout, stderr: run.stderr };
  }

  function expectReport(run: { code: number | null; stdout: string; stderr: string }): void {
    expect(run.code, `${run.stdout}${run.stderr}`).toBe(1);
    expect(run.stderr).toContain("HIT: test/violator.ts");
  }

  // Skipped on Deno, which will not start a folder's name.
  it.skipIf("Deno" in globalThis)(
    "by its name without the extension, beside a folder of that name",
    () => {
      expectReport(startOverViolator(["scripts/phi-scan"]));
    },
  );

  // Skipped on Bun and Deno, where tsx given no argument never reads its standard input.
  it.skipIf("Deno" in globalThis || process.versions["bun"] !== undefined)(
    "from standard input, with no argument",
    () => {
      const source = readFileSync(join(process.cwd(), "scripts", "phi-scan.ts"), "utf8");
      // The script takes its repository from its own path, which standard input does not have, so it
      // refuses rather than reporting. It must not exit 0.
      const run = startOverViolator([], source);
      expect(run.code, `${run.stdout}${run.stderr}`).toBe(2);
      expect(run.stderr).toContain("allow-list not found");
    },
  );

  // Skipped on Deno, which does not load the module: it ignores `--import` beside `-e`, and it has no
  // `import()` in the inline script it runs for tsx.
  it.skipIf("Deno" in globalThis)("by --import, ahead of an inline script", () => {
    expectReport(startOverViolator(["--import", "./scripts/phi-scan.ts", "-e", "0"]));
  });

  it.skipIf("Deno" in globalThis)("by an import() in an inline script", () => {
    expectReport(startOverViolator(["-e", 'import("./scripts/phi-scan.ts")']));
  });

  it("but scans nothing when another script file imports it", () => {
    const run = startOverViolator(["test/importer.ts"]);
    expect(run.code, run.stderr).toBe(0);
    // Node may warn here about tsx itself, so only the scanner's own output is looked for.
    expect(run.stdout + run.stderr).not.toContain("[phi-scan]");
  });
});
