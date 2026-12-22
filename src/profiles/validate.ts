/**
 * Validation helpers for `defineAstmProfile`. Every validator returns `void` on
 * success and throws {@link AstmProfileDefinitionError} on failure. The name
 * validator is split out so the factory can call it FIRST and pass `opts.name` to
 * every subsequent throw site (a bad-tolerance error should name the profile it
 * came from).
 *
 * The load-bearing check is {@link validateTolerations}: it refuses any `tolerate`
 * entry whose code is unknown, whose rationale is empty, or, the safety rule,
 * whose code is **safety-critical** (default-deny; see `src/profiles/safety.ts`).
 * That refusal is what lets the rest of the system treat "an active profile" as
 * safe by construction: it can only ever quiet a benign, value-preserving warning.
 *
 * Zero runtime deps: inlined Levenshtein for the "did you mean?" hint.
 *
 * @internal
 */

import { AstmProfileDefinitionError } from "./errors.js";
import { ALL_ASTM_WARNING_CODES, isSafetyCriticalCode } from "./safety.js";
import type { AstmQuirkTolerance, DefineAstmProfileOptions } from "./types.js";

/**
 * Known top-level option keys accepted by `defineAstmProfile`. Any key outside this
 * list throws with an optional Levenshtein-based "did you mean?" hint.
 *
 * @internal
 */
const KNOWN_OPTION_KEYS: readonly string[] = [
  "name",
  "description",
  "tolerate",
  "transport",
  "provenance",
  "extends",
];

/** The two legal {@link AstmFraming} values a profile's `transport` may take. */
const KNOWN_TRANSPORTS: readonly string[] = ["framed", "raw"];

/**
 * Iterative DP Levenshtein distance. Zero-dep, ≤15 LoC; used only for the
 * unknown-option-key hint.
 *
 * @internal
 */
function levenshtein(a: string, b: string): number {
  if (a.length === 0) return b.length;
  let prev: number[] = [];
  for (let j = 0; j <= b.length; j++) prev.push(j);
  for (let i = 1; i <= a.length; i++) {
    const curr: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      // The `?? 0` fallbacks only satisfy the type checker: `prev` holds b.length + 1 entries and
      // `curr` holds j entries here, so `prev[j]`, `curr[j - 1]` and `prev[j - 1]` are all set.
      /* v8 ignore next -- each index read here is in range (see above), so no fallback is taken */
      curr.push(Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost));
    }
    prev = curr;
  }
  /* v8 ignore next -- `prev` holds b.length + 1 entries, so this index is in range */
  return prev[b.length] ?? 0;
}

/**
 * How a refusal shows a value it was given: as JSON, or as its type alone when it has no JSON form.
 * `JSON.stringify` throws on a BigInt, on an object that contains itself, and on one whose own
 * conversion throws, and that error would replace the refusal being written.
 *
 * @internal
 */
function shown(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return `[unprintable ${typeof value}]`;
  }
}

/**
 * Validate the profile NAME (fail-fast). Throws on null/undefined opts, a
 * non-string name, or an empty/whitespace-only name.
 *
 * @internal
 */
export function validateProfileName(opts: DefineAstmProfileOptions): void {
  if (opts === null || opts === undefined) {
    throw new AstmProfileDefinitionError(
      `defineAstmProfile: options is required and must be an object. Received: ${String(opts)}.`,
    );
  }
  if (typeof opts.name !== "string") {
    throw new AstmProfileDefinitionError(
      "defineAstmProfile: 'name' is required and must be a non-empty string. " +
        `Received: ${shown((opts as { name?: unknown }).name)}.`,
    );
  }
  if (opts.name.trim().length === 0) {
    throw new AstmProfileDefinitionError(
      "defineAstmProfile: 'name' is required and must be a non-empty string. " +
        `Received: ${shown(opts.name)}.`,
      opts.name,
    );
  }
}

/**
 * Validate TOP-LEVEL option keys. Throws on any unknown key with a
 * Levenshtein-based hint when the edit distance to a known key is ≤ 2.
 *
 * @internal
 */
export function validateOptionKeys(opts: DefineAstmProfileOptions): void {
  for (const key of Object.keys(opts)) {
    if (KNOWN_OPTION_KEYS.includes(key)) continue;
    let hint: string | undefined;
    for (const known of KNOWN_OPTION_KEYS) {
      if (levenshtein(key, known) <= 2) {
        hint = known;
        break;
      }
    }
    throw new AstmProfileDefinitionError(
      `Profile '${opts.name}' has unknown option key '${key}'. ` +
        (hint !== undefined ? `Did you mean '${hint}'? ` : "") +
        `Known keys: ${KNOWN_OPTION_KEYS.join(", ")}.`,
      opts.name,
    );
  }
}

/**
 * Validate the optional `transport` override: absent, or exactly `"framed"` /
 * `"raw"`. A profile that forces framing must force a real framing.
 *
 * @internal
 */
export function validateTransport(opts: DefineAstmProfileOptions): void {
  if (opts.transport === undefined) return;
  if (typeof opts.transport !== "string" || !KNOWN_TRANSPORTS.includes(opts.transport)) {
    throw new AstmProfileDefinitionError(
      `Profile '${opts.name}' has an invalid 'transport' ${shown(opts.transport)}. ` +
        `It must be one of: ${KNOWN_TRANSPORTS.join(", ")}.`,
      opts.name,
    );
  }
}

/**
 * Validate a `tolerate` list: every entry's `code` must be a real warning code,
 * must **not** be safety-critical (default-deny), and must carry a non-empty
 * `rationale` (a tolerated deviation without a stated, grounded reason is exactly
 * the "invented quirk" the anti-invention rule forbids). Runs post-merge so a
 * tolerance inherited from a rogue parent is caught too.
 *
 * @internal
 */
export function validateTolerations(
  tolerate: readonly AstmQuirkTolerance[],
  profileName: string,
): void {
  for (const t of tolerate) {
    if (typeof t.code !== "string" || !ALL_ASTM_WARNING_CODES.has(t.code)) {
      throw new AstmProfileDefinitionError(
        `Profile '${profileName}' tolerate entry has unknown warning code ${shown(t.code)}. ` +
          `Only real codes from the record / frame / LTP registries may be named.`,
        profileName,
      );
    }
    if (isSafetyCriticalCode(t.code)) {
      throw new AstmProfileDefinitionError(
        `Profile '${profileName}' may not tolerate '${t.code}': it is a safety-critical warning ` +
          `code (a result value / flag / status / range / units, patient or comment context, ` +
          `message-kind ambiguity, code system, an unrecognized record type, or a frame / LTP ` +
          `integrity warning). A profile quiets benign structural noise, never a deviation that could ` +
          `change a clinical reading, report a lost message boundary, or corrupt the wire: it can ` +
          `never make a bad checksum "ok", a cancelled result read "final", or quiet the warning ` +
          `that says two messages were read as one.`,
        profileName,
      );
    }
    if (typeof t.rationale !== "string" || t.rationale.trim().length === 0) {
      throw new AstmProfileDefinitionError(
        `Profile '${profileName}' tolerate entry for '${t.code}' needs a non-empty 'rationale' ` +
          `documenting the real, grounded deviation it expects.`,
        profileName,
      );
    }
  }
}
