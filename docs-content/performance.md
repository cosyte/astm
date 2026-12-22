---
id: performance
title: Performance
sidebar_label: Performance
description: "What we measure on @cosyte/astm and how, the guards in the test suite that fail on a hang or a slower-than-linear path, and how to run them."
---

# Performance

This page describes what we measure on `@cosyte/astm`, how, and how to run it yourself. The shared
method every Cosyte package follows (throughput, latency percentiles, memory, import time and bundle
size, and how a pull request is compared with `main`) is written down in the performance standard in
[cosyte/config's decision records](https://github.com/cosyte/config/tree/main/documentation/decisions).
The numbers for the current release are in [Current numbers](#current-numbers) below.

## What is measured today

`bench/astm.bench.mjs` measures the built package on synthetic traffic in the shapes an analyzer
interface sees: the small result message an analyzer sends all day, a long result session of 100 to
10,000 results across many patients and orders, that session framed for the wire, and a result with
a large base64 payload over many frames. Each is parsed, validated (the strict parse, then the stream
split into messages) and built. `bench/shapes.mjs` builds every input in code, and
`test/perf/bench-shapes.test.ts` holds that each is what `buildAstmMessage` and
`serializeFramedAstm` write, and that each reads with no warning under `strict`.

A reading reports throughput, latency at the 50th, 95th and 99th percentiles, allocations, peak
heap, a long run for leaks, and the cold import with its gzip size. `pnpm bench:profile` measures
each size of 64 KiB or more in a fresh process (peak resident memory and single-call time), then
profiles the hottest paths. On a pull request CI compares the base build with the head at each
shape's first size, and `.github/workflows/bench.yml` takes a reading and a profile on a hosted
runner when `bench/` changes. Both are advisory: neither fails a pull request.

What does fail a pull request is the scaling gate and a set of guards that fail when the parser or
the frame decoder takes time or memory out of proportion to its input. They catch the regressions
that matter most for a byte-level parser, a hang or a path slower than linear on hostile input,
without asserting a throughput figure that would depend on the machine.

## The scaling gate

`pnpm test:perf` runs the scaling gates in `test/perf/scaling-gate.perf.ts` on every pull request.
They fail when the record parse, the strict validation, the record build or the framed parse grows
faster than its input. They run apart from `pnpm test` and never under coverage.

The same command then runs the long run in `test/perf/long-run/`: 20,000 calls each of the framed
parse, the strict validation and the framed write on a 66 KiB payload, which fail when the settled
heap grows with the calls.

## The guards in the test suite

| Guard                | Fails when                                                                                                                            | Where                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Per-case CPU budget  | one fuzz case uses more CPU time than a fixed floor plus an allowance that grows linearly with its input, at its best of several runs | every fuzz target over the frame decoder and the record parser |
| Per-case memory cap  | one fuzz case grows the heap and buffers by more than a fixed cap, at its best of several runs                                        | the same fuzz targets                                          |
| Linear numeric check | the check behind `ASTM_RECORD_UNITS_ABSENT` takes time out of proportion on a value made of long whitespace runs                      | `test/records/numeric-value-backtracking.test.ts`              |

The budget is CPU time rather than wall-clock time, so a busy machine that keeps a case waiting for a
core does not fail it. A case over its budget is run again, and fails only when every run is over,
so a garbage collection that lands in one run does not fail a case on its own. The nightly fuzz run applies the same
budget to every case it generates for its whole time budget.

The linear numeric check exists because an earlier form of that pattern took time quadratic in the
length of a whitespace run, so a long enough value could hold the parser for minutes. The test pins
the linear form and checks that it classifies values exactly as the old one did.

## What these guards are not

- **Not a throughput figure.** They bound how cost grows with input; they do not say how many
  messages a second the parser reads.
- **Not a comparison with other libraries.** That is a separate suite with its own written method.
- **Not a behavior contract.** Nothing here changes how a stream is parsed.

## Run them yourself

```bash
pnpm install --frozen-lockfile
pnpm fuzz                                                      # the fuzz targets, with their budgets
ASTM_FUZZ_SEED=12345 ASTM_FUZZ_SECONDS=120 pnpm fuzz           # a longer run, as the nightly does
pnpm exec vitest run test/records/numeric-value-backtracking.test.ts   # the linear numeric check
pnpm test:perf                                                 # the scaling gate

# A benchmark reading and a profile of the built package, and a comparison of two builds.
pnpm build
pnpm bench:reading --out bench-results/reading.json --summary bench-results/reading.md
node bench/budgets.mjs bench-results/reading.json
pnpm bench:compare --base <base checkout>/dist/index.mjs --head dist/index.mjs
pnpm bench:profile --out bench-results/profile
```

## Current numbers

The numbers for this section are measured on `main` at each release and filled in when the release
is built. They are never typed by hand.
