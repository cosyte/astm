/** The long run's self-check: the same measure sees a leak. See `test/_helpers/long-run.ts`. */

import { describe, expect, it } from "vitest";

import * as astm from "../../../src/index.js";
import { BOUND_BYTES, CALLS_PER_ROUND, growth, ROUNDS, WIRE } from "../../_helpers/long-run.js";

describe("the long run on the 66 KiB framed payload", () => {
  it("would see a parse that keeps 24 bytes a call", () => {
    const kept: string[] = [];
    const leaking = (i: number): unknown => {
      kept.push(`kept ${String(i)}`);
      return astm.parseFramedAstm(WIRE);
    };
    expect(growth(leaking)).toBeGreaterThan(BOUND_BYTES);
    expect(kept.length).toBe(CALLS_PER_ROUND * ROUNDS);
  });
});
