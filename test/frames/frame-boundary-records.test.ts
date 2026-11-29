import { describe, expect, it } from "vitest";

import { composeAstmFrames, decodeAstmFrames } from "../../src/index.js";

/**
 * A record whose length is a whole number of full frames ends on its last full frame: no empty
 * frame follows it, so the frame numbers of the records after it run on without a gap. The record
 * text is synthetic filler.
 */

describe("a record exactly one or two frames long", () => {
  for (const frames of [1, 2]) {
    it(`fills ${String(frames)} frame(s) and the next record takes the next number`, () => {
      const full = "R".padEnd(240 * frames, "x");
      const decoded = decodeAstmFrames(composeAstmFrames([full, "L|1\r"]));
      expect(decoded.warnings).toEqual([]);
      expect(decoded.frames.map((f) => f.frameNumber)).toEqual(
        Array.from({ length: frames + 1 }, (_, i) => (i + 1) % 8),
      );
      expect(decoded.frames.map((f) => f.text.length)).toEqual([
        ...Array.from({ length: frames }, () => 240),
        4,
      ]);
    });
  }
});
