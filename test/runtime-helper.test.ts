/**
 * Tests for `test/_helpers/runtime.ts`: the command a test starts `tsx` with.
 *
 * On Node the helper runs tsx's command-line entry file directly. That file's path is tsx's own
 * business: its manifest names it in `bin`, and a release may move it. These cases pin that the
 * helper reads the path from the manifest instead of spelling it.
 */

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { ON_NODE, TSX_COMMAND, TSX_PREFIX, tsxEntryFrom } from "./_helpers/runtime.js";

const dirs: string[] = [];

afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** A throwaway package directory holding only a manifest with the given `bin` field. */
function manifestWithBin(bin: unknown): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "astm-runtime-helper-")));
  dirs.push(dir);
  mkdirSync(join(dir, "pkg"));
  const path = join(dir, "pkg", "package.json");
  writeFileSync(path, JSON.stringify({ name: "tsx", bin }));
  return path;
}

describe("tsxEntryFrom", () => {
  it("resolves a `bin` written as one path against the manifest's directory", () => {
    const path = manifestWithBin("./lib/run.mjs");
    expect(tsxEntryFrom(path)).toBe(resolve(dirname(path), "lib", "run.mjs"));
  });

  it("resolves the `tsx` entry of a `bin` written as a map", () => {
    const path = manifestWithBin({ other: "./other.mjs", tsx: "./bin/tsx.mjs" });
    expect(tsxEntryFrom(path)).toBe(resolve(dirname(path), "bin", "tsx.mjs"));
  });

  it("refuses a manifest that names no tsx entry", () => {
    expect(() => tsxEntryFrom(manifestWithBin(undefined))).toThrow(/bin/);
    expect(() => tsxEntryFrom(manifestWithBin({ other: "./other.mjs" }))).toThrow(/bin/);
  });
});

describe("the tsx command", () => {
  it.skipIf(!ON_NODE)("on Node, runs the entry file the installed tsx manifest names", () => {
    const manifest = createRequire(import.meta.url).resolve("tsx/package.json");
    expect(TSX_COMMAND).toBe(process.execPath);
    expect(TSX_PREFIX).toEqual([tsxEntryFrom(manifest)]);
  });
});
