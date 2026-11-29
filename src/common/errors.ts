/**
 * Fatal error taxonomy for the `@cosyte/astm` record parser.
 *
 * Tier-3 **fatal** codes mark input the parser cannot recover into a structured
 * `AstmMessage`; anything less severe is a Tier-2 warning (see `./warnings.ts`).
 * `AstmParseError` is thrown directly and consumers narrow via the `code`
 * discriminant. {@link AstmFatalCode} is **closed**: these three are all of it. The frame
 * codec reuses `ASTM_EMPTY_INPUT` (an empty stream is fatal in both its lenient and strict
 * modes) but does not widen the union, its own thrown errors are separate types with
 * their own discriminants: {@link AstmFrameEncodeError} carries
 * `ASTM_FRAME_EMPTY_RECORD`, and {@link AstmFrameStrictError} carries the rejected
 * warnings rather than a `code`. So narrowing an `AstmParseError` on `code` will only
 * ever see a value from this set.
 */

import type { AstmPosition } from "./position.js";

/**
 * Stable string codes for every Tier-3 fatal the record parser may throw.
 * Consumers narrow on `err.code` to react to specific structural failures.
 * Renaming a code is a **breaking change**.
 *
 * @example
 * ```ts
 * import { parseAstmRecords, ASTM_FATAL_CODES, AstmParseError } from "@cosyte/astm";
 * try {
 *   parseAstmRecords("");
 * } catch (err) {
 *   if (err instanceof AstmParseError && err.code === ASTM_FATAL_CODES.ASTM_EMPTY_INPUT) {
 *     // handle empty input
 *   }
 * }
 * ```
 */
export const ASTM_FATAL_CODES = {
  /** Input was empty or whitespace-only: there is nothing to parse. Shared across layers. */
  ASTM_EMPTY_INPUT: "ASTM_EMPTY_INPUT",
  /** The first record is not an `H` (header) record: an ASTM message must lead with `H`. */
  ASTM_RECORD_NO_HEADER: "ASTM_RECORD_NO_HEADER",
  /**
   * The first `H` record could not declare all four delimiters (field/repeat/component/escape).
   * One code, four reasons, and the message says which: the record is not a header, it is shorter
   * than a header plus a three-character definition, its definition field holds fewer than three
   * characters before the next field separator, or its field separator is also one of the other
   * three. Only the second of those is "too short", so read the message rather than assuming it.
   *
   * **Two of the four cannot be reached on this fatal, and are not dead code.** A first record that
   * is not an `H` raises `ASTM_RECORD_NO_HEADER` before the declaration is ever read, and a field
   * separator reused among the other three ends the delimiter definition where it appears, so the
   * truncation reason answers first. The reader names all four because it is also called directly
   * and on later headers, where the same conditions are a warning rather than this fatal.
   */
  ASTM_RECORD_UNDECLARED_DELIMITERS: "ASTM_RECORD_UNDECLARED_DELIMITERS",
} as const;

/**
 * A value from {@link ASTM_FATAL_CODES}: the type carried by a thrown {@link AstmParseError}.
 */
export type AstmFatalCode = (typeof ASTM_FATAL_CODES)[keyof typeof ASTM_FATAL_CODES];

/**
 * The earlier name of {@link ASTM_FATAL_CODES}: the same object, kept for one minor release.
 *
 * @deprecated Use {@link ASTM_FATAL_CODES}. This name is removed in the next minor release.
 */
export const FATAL_CODES = ASTM_FATAL_CODES;

/**
 * The earlier name of {@link AstmFatalCode}, kept for one minor release.
 *
 * @deprecated Use {@link AstmFatalCode}. This name is removed in the next minor release.
 */
export type FatalCode = AstmFatalCode;

/**
 * Thrown by {@link parseAstmRecords} when the input violates one of the Tier-3
 * unrecoverable structural rules (empty input, no leading `H`, or an `H` that
 * cannot declare its delimiters). Carries positional context so consumers can
 * log an actionable error.
 *
 * **PHI:** the error carries a stable code + position only, never a field value.
 *
 * @example
 * ```ts
 * import { parseAstmRecords, AstmParseError } from "@cosyte/astm";
 * try {
 *   parseAstmRecords("P|1");
 * } catch (err) {
 *   if (err instanceof AstmParseError && err.code === "ASTM_RECORD_NO_HEADER") {
 *     // err.position is available; err carries no field value
 *   }
 * }
 * ```
 */
export class AstmParseError extends Error {
  public readonly code: AstmFatalCode;
  public readonly position: AstmPosition;

  /**
   * Construct a new `AstmParseError`. Both fields are required so every thrower
   * populates positional context and no PHI-bearing snippet is ever attached.
   *
   * @internal
   */
  public constructor(code: AstmFatalCode, message: string, position: AstmPosition) {
    super(message);
    this.name = "AstmParseError";
    this.code = code;
    this.position = position;
  }
}
