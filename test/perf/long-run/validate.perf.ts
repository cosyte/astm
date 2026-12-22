/** The long run over the strict validation. See `test/_helpers/long-run.ts`. */

import { describe, expect, it } from "vitest";

import { validate } from "../../../bench/astm.bench.mjs";
import * as astm from "../../../src/index.js";
import { BOUND_BYTES, growth, WIRE } from "../../_helpers/long-run.js";

describe("the long run on the 66 KiB framed payload", () => {
  it("validates with a settled heap that does not grow with the calls", () => {
    expect(growth(() => validate(astm, WIRE))).toBeLessThan(BOUND_BYTES);
  });
});
