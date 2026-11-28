# GitHub repository description

The single line this repository proposes for its GitHub "About" description,
committed here so it can be read, reviewed and copied without anyone having to
retype it.

The line is built from the description formula shared across the sibling
`@cosyte/*` healthcare-standard parsers, so the repositories read as one product
family rather than as independently worded projects.

## Proposed line

```text
ASTM parser, serializer, and builder for Node.js and TypeScript: lenient on parse, with a builder that writes spec-clean records.
```

It is byte-identical to the `description` field in `package.json`, which is the
same sentence npm renders on the package page.

## The formula

    <STANDARD> <capabilities> for Node.js and TypeScript: <differentiator>.

- `<STANDARD>`: the healthcare data standard this repository implements, named
  the way the sibling repositories name it. Here that token is `ASTM`, and the
  line starts with it.
- `<capabilities>`: the primary artifacts the package ships, as a comma separated
  noun list. Here: `parser, serializer, and builder`.
- `for Node.js and TypeScript`: verbatim, identical in every sibling repository.
  It is the phrase that makes them read as one family.
- `<differentiator>`: one short clause on what this implementation is like, with
  no marketing superlatives, no version numbers and no links. Here:
  `lenient on parse, with a builder that writes spec-clean records`, which names
  what the parse and the builder each do rather than praising them. It says
  nothing about the serializer's output, which normalizes delimiters and escapes
  rather than repeating the bytes it read.
- Terminated by a single `.`.

## Constraints

Every one of these is checkable by reading the fenced line above.

1. Exactly one line, with no embedded newline.
2. Between 40 and 140 characters inclusive. Counted from the fenced line above,
   this one is 129.
3. Printable US-ASCII only: no en dash, no em dash, no smart quotes, no emoji.
4. Begins with `ASTM ` and contains `for Node.js and TypeScript`.
5. Ends with a `.`, and carries no leading or trailing whitespace.

## Was a rewrite required?

Yes, once. The earlier line called the serializer's output spec-clean. The
differentiator now names the parse and the builder instead. The new line
satisfies all five constraints above and every clause of the formula, and it is
byte-identical to the `description` in `package.json`.

## Application status

**NOT APPLIED.** This file is a proposal of record and nothing more. The GitHub
repository description field has not been changed, and this file makes no claim
about what that field holds today: producing this file involved no read of it and
no write to it.

Applying it is the repository operator's action. Copy the fenced line above into
the GitHub repository description field, with no editing. Nothing else in this
repository changes when they do.
