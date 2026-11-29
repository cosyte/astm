import { describe, expect, it } from "vitest";

import { interpretResultStatus, parseReferenceRange } from "../../src/index.js";

/**
 * Whitespace around a result status or a reference range is not part of it: the value inside is
 * read as if it were sent bare, and the raw text is kept as sent. All values are synthetic.
 */

describe("a padded result status", () => {
  it("is read as the code inside the padding", () => {
    expect(interpretResultStatus(" F ")).toMatchObject({
      raw: " F ",
      code: "F",
      recognized: true,
      isActiveFinal: true,
    });
  });
});

describe("a padded reference range", () => {
  it("is read as the range inside the padding", () => {
    expect(parseReferenceRange(" <5 ")).toEqual({ raw: " <5 ", high: "5", kind: "open-low" });
    expect(parseReferenceRange(" 3.5-5.1 ")).toEqual({
      raw: " 3.5-5.1 ",
      low: "3.5",
      high: "5.1",
      kind: "closed",
    });
  });
});
