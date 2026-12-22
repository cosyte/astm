import { defineConfig } from "vitest/config";

/**
 * The long run's own Vitest run, the second half of `pnpm test:perf`: each file under
 * `test/perf/long-run/` makes 20,000 calls and holds the settled heap of its own process flat. It
 * starts only once the scaling gates have finished, because it would disturb a timed phase, and
 * never runs under coverage.
 *
 * Its files run side by side, one process each: they read the heap, which a neighbor cannot move,
 * and not a clock.
 */
export default defineConfig({
  test: {
    include: ["test/perf/long-run/*.perf.ts"],
    pool: "forks",
    maxWorkers: 4,
    testTimeout: 180_000,
  },
});
