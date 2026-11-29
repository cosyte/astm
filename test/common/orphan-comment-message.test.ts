import { describe, expect, it } from "vitest";

import { orphanComment } from "../../src/index.js";

/** The orphan comment warning carries a fixed message that names what was done with the comment. */

describe("the orphan comment warning", () => {
  it("says the comment was attached to the message root", () => {
    expect(orphanComment({ recordIndex: 5, recordType: "C" }).message).toMatch(
      /no valid preceding parent, attached to the message root/u,
    );
  });
});
