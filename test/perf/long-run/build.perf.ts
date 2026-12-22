/** The long run over the framed write. See `test/_helpers/long-run.ts`. */

import { describe, expect, it } from "vitest";

import * as astm from "../../../src/index.js";
import { BOUND_BYTES, growth, MESSAGE } from "../../_helpers/long-run.js";

describe("the long run on the 66 KiB framed payload", () => {
  it("builds with a settled heap that does not grow with the calls", () => {
    expect(growth(() => astm.serializeFramedAstm(MESSAGE))).toBeLessThan(BOUND_BYTES);
  });
});
