import { describe, expect, it } from "vitest";

import {
  defineLivdCatalog,
  livdAmbiguousMapping,
  livdUnmappedCode,
  lookupLivdForRecord,
  parseAstmRecords,
  results,
} from "../../src/index.js";

/**
 * An ambiguous LIVD answer reaches a record's annotation whole: the candidate rows' attributes the
 * catalog returned are carried, not only the candidate LOINCs. The two LIVD warnings carry a fixed
 * message that names the outcome. Every code and LOINC below is synthetic.
 */

const catalog = defineLivdCatalog([
  { vendorCode: "687", loinc: "99999-1", representativeUnit: "mg/dL" },
  { vendorCode: "687", loinc: "99999-2", representativeUnit: "mmol/L" },
]);

describe("an ambiguous mapping on a record", () => {
  it("carries each candidate row's attributes as the catalog returned them", () => {
    const msg = parseAstmRecords("H|\\^&\rR|1|^^^687|28.6||||F\rL|1\r");
    const [result] = results(msg);
    if (result === undefined) throw new Error("expected a result record");
    const { mapping } = lookupLivdForRecord(result, catalog);
    expect(mapping).toEqual(catalog.lookup("687"));
    expect(mapping).toMatchObject({
      status: "ambiguous",
      candidateDetails: [
        { loinc: "99999-1", representativeUnit: "mg/dL" },
        { loinc: "99999-2", representativeUnit: "mmol/L" },
      ],
    });
  });
});

describe("the LIVD warnings", () => {
  const at = { recordIndex: 1, recordType: "R" };

  it("say the code was surfaced unmapped", () => {
    expect(livdUnmappedCode(at).message).toMatch(/no LIVD mapping, surfaced unmapped/u);
  });

  it("say the code was surfaced ambiguous", () => {
    expect(livdAmbiguousMapping(at).message).toMatch(/multiple distinct LOINCs/u);
  });
});
