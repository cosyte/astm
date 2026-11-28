# AGENTS.md

`@cosyte/astm` is our TypeScript library that parses, serializes, and builds ASTM
laboratory-instrument traffic: E1381 framing, E1394 records, and LIVD-based LOINC lookup. It is
published on npm under MIT and copies the API of `@cosyte/hl7`.

## Build and test

Use Node.js 22.22.2 or later (the floor `@cosyte/process` sets for the dev tools; the package itself
runs on any Node 22) and the pnpm that `packageManager` in `package.json` pins, first on `PATH`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## The gate

Run these from the repository root before you push, in this order. It is what CI runs: the shared
`verify` job first, then this repository's `examples`, `documents`, dash, and internal-reference
jobs.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format:check
pnpm phi-scan
pnpm test
pnpm test:coverage
pnpm build
pnpm attw
pnpm smoke
pnpm typecheck:examples
pnpm lint:examples
pnpm examples
pnpm phi-scan:examples
pnpm check:readme
pnpm check:claude-card
pnpm check:catalog
pnpm check:docs-content
pnpm check:docs-reference
pnpm check:no-emdash
pnpm check:no-internal-refs
```

CI runs these beside `verify`, in jobs of their own:

```sh
pnpm quality:check --base origin/main                                        # after test:coverage
pnpm mutate changed --base origin/main && pnpm quality:mutation --base origin/main
pnpm test:perf
```

It also runs the suite under Bun and Deno, and on a pull request reads the title, body, and commit
messages for dashes. `docs-content/testing-and-quality.md` and `docs-content/performance.md` say
what each check catches and how the scheduled runs work.

## Rules

- Synthetic data only. Real patient data never enters this repository: not in a fixture, a test, a
  log, an issue, or a commit. `pnpm phi-scan` runs on every commit.
- A change to anything in the npm tarball (`src/`, `README.md`, or a `package.json` field npm shows)
  carries a patch changeset (`pnpm changeset`); a change to `docs-content/`, tests, CI, or scripts
  carries none. `.changeset/README.md` has the rest.
- No em or en dashes anywhere, commit messages included.
- Explanation of how something works belongs in `docs-content/`, not in this file or in `CLAUDE.md`.

`CLAUDE.md` holds the rules that bind changes here and the failure behind each.

## Contributing

Contributions follow the organization's
[contributing guide](https://github.com/cosyte/.github/blob/main/CONTRIBUTING.md).
