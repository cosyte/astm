import { describe, expect, it } from "vitest";

import { parseAstmDate } from "../../src/index.js";

/**
 * The edges of the date reader: surrounding whitespace is not part of a timestamp, and anything
 * but digits on either side of the run is not a timestamp at all. Every date below is synthetic.
 */

describe("parseAstmDate", () => {
  it("reads a run of digits with whitespace around it as the run", () => {
    expect(parseAstmDate(" 20240315 ")).toMatchObject({
      raw: "20240315",
      year: 2024,
      month: 3,
      day: 15,
      precision: "day",
    });
  });

  it("refuses text before or after the digits", () => {
    expect(parseAstmDate("X20240315")).toBeUndefined();
    expect(parseAstmDate("20240315X")).toBeUndefined();
  });
});
