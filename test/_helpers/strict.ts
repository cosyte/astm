import { ASTM_FATAL_CODES, AstmParseError } from "../../src/index.js";

/**
 * Strict mode throws the same `AstmParseError` a fatal throws, with the code of the warning it
 * rejected. These helpers tell the two apart by that code, so a test that expects a strict
 * rejection cannot pass on a fatal.
 */

const FATAL: ReadonlySet<string> = new Set(Object.values(ASTM_FATAL_CODES));

/** The start of every strict-mode message, for `toThrow`, which takes no predicate. */
export const STRICT_REJECTION = /^Strict mode rejected /u;

/** Whether `err` is a strict-mode rejection: an `AstmParseError` whose code is not a fatal code. */
export function isStrictRejection(err: unknown): err is AstmParseError {
  return err instanceof AstmParseError && !FATAL.has(err.code);
}

/** Run `fn`, and return the strict-mode rejection it throws. Fails when it throws nothing else. */
export function strictRejection(fn: () => unknown): AstmParseError {
  try {
    fn();
  } catch (err) {
    if (isStrictRejection(err)) return err;
    throw err;
  }
  throw new Error("expected a strict-mode rejection, and nothing was thrown");
}
