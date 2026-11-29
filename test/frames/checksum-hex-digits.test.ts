import { describe, expect, it } from "vitest";

import { parseChecksumHex } from "../../src/index.js";

/**
 * A declared checksum is two hex digits. The characters next to the digit and letter ranges in
 * ASCII (`/` below `0`, `:` to `@` between `9` and `A`, `G` above `F`) are not digits, so a
 * checksum holding one is unreadable rather than read as some value.
 */

/** The bytes of `text`, one per character. */
function bytes(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

describe("parseChecksumHex", () => {
  it("reads every hex digit at either end of its range", () => {
    expect(parseChecksumHex(bytes("09"), 0, 1)).toBe(0x09);
    expect(parseChecksumHex(bytes("AF"), 0, 1)).toBe(0xaf);
    expect(parseChecksumHex(bytes("af"), 0, 1)).toBe(0xaf);
  });

  it("refuses a character just outside the digit and letter ranges", () => {
    for (const neighbour of ["/", ":", "@", "G", "`", "g"]) {
      expect(parseChecksumHex(bytes(`${neighbour}0`), 0, 1), neighbour).toBeUndefined();
      expect(parseChecksumHex(bytes(`0${neighbour}`), 0, 1), neighbour).toBeUndefined();
    }
  });
});
