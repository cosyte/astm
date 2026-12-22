/** The long run over the framed parse. See `test/_helpers/long-run.ts`. */

import { describe, expect, it } from "vitest";

import * as astm from "../../../src/index.js";
import { BOUND_BYTES, growth, WIRE } from "../../_helpers/long-run.js";

describe("the long run on the 66 KiB framed payload", () => {
  it("parses with a settled heap that does not grow with the calls", () => {
    expect(growth(() => astm.parseFramedAstm(WIRE))).toBeLessThan(BOUND_BYTES);
  });
});
