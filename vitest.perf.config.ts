import { defineConfig } from "vitest/config";

/**
 * The scaling gates' own Vitest run, `pnpm test:perf`: the tests that read a clock, run apart from
 * `pnpm test` and never under coverage. Coverage instrumentation compiles a counter into every
 * measured function, at a cost that does not cancel cleanly in a ratio, so `@cosyte/test-utils/perf`
 * asks for a run of its own.
 *
 * Two projects, one after the other (`groupOrder`):
 *
 * - `gates`: one file at a time in one fork, so no other test shares the machine with a timed phase;
 * - `long-run`: started once the gates have finished. Its files run side by side, one process each.
 *   They read their own process's heap, which a neighbor cannot move, and not a clock.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "gates",
          include: ["test/perf/**/*.perf.ts"],
          exclude: ["test/perf/long-run/**"],
          pool: "forks",
          maxWorkers: 1,
          sequence: { groupOrder: 0 },
          // A phase is well under a second, but the warmup may take up to its 5 s bound per axis,
          // and each self-check runs a deliberately quadratic version of its work at the same sizes.
          testTimeout: 180_000,
        },
      },
      {
        test: {
          name: "long-run",
          include: ["test/perf/long-run/*.perf.ts"],
          pool: "forks",
          maxWorkers: 4,
          sequence: { groupOrder: 1 },
          testTimeout: 180_000,
        },
      },
    ],
  },
});
