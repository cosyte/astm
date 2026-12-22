/**
 * `defineAstmProfile` refuses a value it cannot print with its own error, never with the `TypeError`
 * that printing the value throws.
 */

import { describe, expect, it } from "vitest";

import {
  defineAstmProfile,
  AstmProfileDefinitionError,
  type DefineAstmProfileOptions,
} from "../../src/index.js";

/** Values `JSON.stringify` throws on, each with how a refusal shows it. */
const cyclic: Record<string, unknown> = {};
cyclic["self"] = cyclic;
const UNPRINTABLE: readonly (readonly [string, unknown, string])[] = [
  ["a BigInt", 1n, "[unprintable bigint]"],
  ["an object that contains itself", cyclic, "[unprintable object]"],
  [
    "an object whose conversion throws",
    {
      toJSON: (): never => {
        throw new Error("no text form");
      },
    },
    "[unprintable object]",
  ],
];

/** The error a definition throws, whatever its class. */
function thrownBy(opts: unknown): unknown {
  try {
    defineAstmProfile(opts as DefineAstmProfileOptions);
  } catch (error) {
    return error;
  }
  return expect.unreachable("the definition was accepted");
}

function refusal(opts: unknown): AstmProfileDefinitionError {
  const error = thrownBy(opts);
  expect(error).toBeInstanceOf(AstmProfileDefinitionError);
  return error as AstmProfileDefinitionError;
}

describe("a profile name that cannot be printed", () => {
  it.each(UNPRINTABLE)("refuses %s with the profile error", (_label, name, shown) => {
    const error = refusal({ name });
    expect(error.message).toBe(
      `defineAstmProfile: 'name' is required and must be a non-empty string. Received: ${shown}.`,
    );
    expect(error.profileName).toBeUndefined();
  });

  it("refuses a symbol with the profile error, and shows it as undefined", () => {
    expect(refusal({ name: Symbol("site") }).message).toBe(
      "defineAstmProfile: 'name' is required and must be a non-empty string. Received: undefined.",
    );
  });
});

describe("any other option that cannot be printed", () => {
  it.each(UNPRINTABLE)("refuses a transport that is %s", (_label, value, shown) => {
    const error = refusal({ name: "site", transport: value });
    expect(error.message).toBe(
      `Profile 'site' has an invalid 'transport' ${shown}. It must be one of: framed, raw.`,
    );
    expect(error.profileName).toBe("site");
  });

  it.each(UNPRINTABLE)("refuses a tolerated code that is %s", (_label, value, shown) => {
    const error = refusal({ name: "site", tolerate: [{ code: value, rationale: "sample" }] });
    expect(error.message).toBe(
      `Profile 'site' tolerate entry has unknown warning code ${shown}. Only real codes from the record / frame / LTP registries may be named.`,
    );
    expect(error.profileName).toBe("site");
  });
});
