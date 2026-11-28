import { readFileSync } from "node:fs";

import { cosyteVitest } from "@cosyte/vitest-config";

/**
 * Vitest config for @cosyte/astm from the shared @cosyte/vitest-config standard.
 *
 * `coverageThresholds` holds lines, branches, functions and statements to the coverage floor in
 * `quality-floor.json`, the one place the numbers are written, for the whole of `src/` (barrels
 * excepted, per the shared standard) and for each directory in `coverageDirs` on its own, so a
 * well-covered directory cannot carry a poorly covered one. `pnpm test:coverage` enforces it. A new
 * source directory is added to `coverageDirs` when it lands. A floor only rises
 * (`pnpm quality:raise`): a line that truly cannot be reached carries an inline `v8 ignore` comment
 * naming its reason, never a lowered number there.
 */
const COVERAGE_DIRS = ["common", "records", "profiles", "frames", "ltp", "terminology"];

/** The coverage floor in `quality-floor.json`, for every metric. */
interface CoverageFloor {
  readonly lines: number;
  readonly branches: number;
  readonly functions: number;
  readonly statements: number;
}

const qualityFloor = JSON.parse(
  readFileSync(new URL("quality-floor.json", import.meta.url), "utf8"),
) as { packages: { ".": { coverage: CoverageFloor } } };
const { lines, branches, functions, statements } = qualityFloor.packages["."].coverage;
const FLOOR = { lines, branches, functions, statements };

export default cosyteVitest({
  coverageDirs: COVERAGE_DIRS,
  coverageThresholds: {
    ...FLOOR,
    ...Object.fromEntries(COVERAGE_DIRS.map((dir) => [`src/${dir}/**`, { ...FLOOR }])),
  },
  test: {
    globals: false,
    environment: "node",
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    testTimeout: 10_000,
    hookTimeout: 10_000,
  },
});
