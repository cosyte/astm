---
id: read-dates
title: Read a timestamp without inventing a timezone
sidebar_label: Read a timestamp
description: "Read an ASTM timestamp at the precision it was sent, and convert it with @cosyte/dates only once you say which offset it was in."
---

# Read a timestamp without inventing a timezone

An ASTM timestamp carries no timezone, so it is not an instant. It is local to the instrument that
wrote it, and nothing on the wire says which zone that was. This page reads timestamps and converts
them without guessing the zone: `@cosyte/dates` refuses to build an instant until you say what the
offset was, and it never reads the host machine's zone or assumes UTC. Either guess would be silent, and either
moves a collection date by a day in every zone west of UTC.

## Read a timestamp

Record fields that hold a timestamp, such as a patient's `birthDate` or a result's `completedAt`,
are parsed for you. `parseAstmDate` reads a digit run on its own. Either way you get an `AstmDate`
at the precision the instrument sent:

```ts runnable
import { parseAstmDate } from "@cosyte/astm";

const day = parseAstmDate("20240315");
day?.precision; // => "day"
day?.hour; // => undefined

const minute = parseAstmDate("202403150930");
minute?.precision; // => "minute"
minute?.minute; // => 30
```

`"20240315"` is a day, not midnight on that day. A digit run that stops halfway through a two-digit
part keeps its raw text, stops at the last whole part, and is marked `truncated`; in a record it
also raises `ASTM_RECORD_PARTIAL_TIMESTAMP`. The dangling digit is never filled with a zero.

## Convert it

Conversions live in `@cosyte/dates`, the one place every Cosyte parser converts a date. An `AstmDate`
is that package's `DateParts` shape, so you pass it as it is: its extra keys (`raw`, `precision`,
`truncated`) are read past. Install it beside this package (`npm install @cosyte/dates`).

```ts no-run @cosyte/dates is a separate package this repository does not install
import { toInstant, toISO } from "@cosyte/dates";
import { parseAstmDate } from "@cosyte/astm";

const collected = parseAstmDate("202403150930");

toISO(collected); // => "2024-03-15T09:30"

// The analyzer runs on US Eastern standard time, five hours west of UTC, so we say so:
toInstant(collected, { offsetMinutes: -300 }).toString(); // => "2024-03-15T14:30:00Z"
```

- `toISO` renders the value at the precision it stated and never ends in `Z` or an offset, because
  an ASTM value has none.
- `toInstant` and `toZonedDateTime` need a zone and a time of day. With no zone they throw
  `DATES_MISSING_ZONE`, and on a day-precision value they throw `DATES_INSUFFICIENT_PRECISION`:
  the host machine's zone is never read and midnight is never assumed.
- A four-digit year below 100 stays that year: `"00500101"` is the year 50, never 1950.

## Expect a refusal for a value that is not a date

The parser is lenient and reads `"19881301"` as month 13 rather than drop the field:

```ts runnable
import { parseAstmDate } from "@cosyte/astm";

parseAstmDate("19881301")?.month; // => 13
```

`@cosyte/dates` refuses it: `toISO` throws a `DatePartsError` with the code `DATES_INVALID_PARTS`,
and `validateParts` returns `{ valid: false }` with an `out-of-range` issue on the month. A
JavaScript `Date` would have rolled month 13 into January of the next year and given back a birth
date a year out, with nothing to say so.

## The helpers this package used to export

`toObject`, `toISO`, `toDate` and `astmDateToLocalISO` are still exported from `@cosyte/astm`, are
deprecated, and are removed in the next minor release. They return `undefined` where `@cosyte/dates`
throws a coded error. Move each call to `@cosyte/dates`: `toISO` keeps its name, `toDate(value, {
assumeOffsetMinutes })` becomes `toInstant(value, { offsetMinutes })`, `toObject(value)` is the value
itself (check it with `validateParts`), and `astmDateToLocalISO` becomes `toISO`.

## Reference

- [`parseAstmDate`](./api/README.md#parseastmdate) and [`AstmDate`](./api/README.md#astmdate)
- [`DateParts`](./api/README.md#dateparts), the shape `@cosyte/dates` reads
