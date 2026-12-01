/**
 * The immutable ASTM record model produced by {@link parseAstmRecords}.
 *
 * A message is a header (which carries the resolved delimiters as provenance), an
 * ordered list of typed records, and the Tier-2 warnings the lenient parser
 * accumulated. Every record keeps its raw {@link AstmField}s **and** the typed
 * accessors relevant to its type: the raw tree is always present so nothing the
 * parser did not model is lost.
 *
 * `H`/`P`/`O`/`R`/`C`/`Q`/`M`/`S`/`L` are modeled; every other type letter is an
 * {@link UnsupportedRecord} (surfaced, never dropped). Alongside the modeled
 * views, this layer always surfaces the safety-critical values **raw**.
 */

import type { Delimiters } from "../common/delimiters.js";
import type { AstmDate } from "../common/dates.js";
import type { UniversalTestId } from "../common/coding-system.js";
import type { AstmRecordWarning } from "../common/warnings.js";
import type { AstmProfile } from "../profiles/types.js";
import type { AbnormalFlag, ReferenceRange, ResultStatus } from "./result-semantics.js";

/**
 * One ASTM field, as split from a record. The tree holds **decoded** component
 * strings (escape sequences already resolved), while {@link AstmField.raw}
 * preserves the exact wire text of the field for round-trip and audit.
 *
 * `components` is the first repeat's components (the common single-repeat case);
 * `repeats` holds every repeat when a field uses the repeat delimiter.
 *
 * The default emit writes `raw` back when it still decodes to `repeats` in the set being
 * written, and re-encodes `repeats` when it does not, so a value is changed by editing
 * `repeats` and `components`.
 */
export interface AstmField {
  /** The exact field text as it appeared on the wire (escapes NOT decoded). */
  readonly raw: string;
  /** Components of the first repeat, each escape-decoded. Empty field → `[""]`. */
  readonly components: readonly string[];
  /** Every repeat, each an array of decoded components. `repeats[0] === components`. */
  readonly repeats: readonly (readonly string[])[];
}

/** Common shape of every parsed record. */
interface RecordBase {
  /** The record's raw type letter. */
  readonly type: string;
  /** 0-based ordinal of the record within the message. */
  readonly recordIndex: number;
  /**
   * The record's fields. `fields[0]` is the type-letter field; data fields are 1-indexed after it.
   *
   * On a record the parser returns this is an enumerable getter, not a data property: a field with
   * no repeat, component or escape character is built the first time `fields` is read, and every
   * read after that returns the same frozen array. Object keys, spread, `JSON.stringify` and
   * `structuredClone` all see it as a value. Every empty field is one shared frozen object.
   */
  readonly fields: readonly AstmField[];
}

/**
 * The `H` (header) record. Carries the delimiters it declared as provenance.
 */
export interface HeaderRecord extends RecordBase {
  readonly type: "H";
  /**
   * The four delimiters **this** header put into force: the set its own fields, and every record
   * after it, were read with.
   *
   * A stream may carry several messages (`H` … `L`) and each header declares its own set, so on a
   * multi-header stream these can differ between headers; {@link AstmMessage.delimiters} is the
   * first header's. When a later header cannot declare a usable set, the set already in force is
   * kept and reported here (with an `ASTM_RECORD_UNREADABLE_REDECLARATION` warning) rather than a
   * guessed one.
   */
  readonly delimiters: Delimiters;
  /**
   * The header's exact wire text (terminator excluded), kept as **provenance**: the
   * delimiters are read from this raw text, never from {@link RecordBase.fields}.
   *
   * The default emit writes this line back as it is when it still reads back as the
   * header's {@link RecordBase.fields} in the set being written, and rebuilds the header
   * from its fields when it does not. To change a header field, edit
   * {@link RecordBase.fields}: `fields[0]` is the type letter, `fields[1]` is the
   * delimiter declaration, and the header's ASTM data fields follow from `fields[2]`.
   * Editing this string instead does not change a field.
   */
  readonly rawLine: string;
}

/**
 * A patient name (`Last^First^Middle`), each component surfaced verbatim.
 *
 * A part is present only when its component carries text. An empty component is absent, never the
 * empty string, whether the sender wrote its delimiter or left it off: `DOE^^` and `DOE` both read
 * `{ last: "DOE" }`, and `^JANE^` reads `{ first: "JANE" }` with no `last`.
 */
export interface PatientName {
  readonly raw: string;
  readonly last?: string;
  readonly first?: string;
  readonly middle?: string;
}

/**
 * The `P` (patient) record.
 *
 * **Safety:** the practice-assigned ID (field 3) and the laboratory-assigned ID
 * (field 4) are modeled as **distinct** fields and never collapsed, conflating
 * them is the primary result-misfiling path.
 */
export interface PatientRecord extends RecordBase {
  readonly type: "P";
  /** Field 2: sequence number. */
  readonly seq?: string;
  /** Field 3: practice-assigned patient ID. Distinct from {@link PatientRecord.laboratoryAssignedId}. */
  readonly practiceAssignedId?: string;
  /** Field 4: laboratory-assigned patient ID. Distinct from {@link PatientRecord.practiceAssignedId}. */
  readonly laboratoryAssignedId?: string;
  /**
   * Field 5: a third patient identifier (e.g. a national/alternate ID), surfaced verbatim. Kept
   * separate from the practice- and laboratory-assigned IDs: the three never collapse into one.
   */
  readonly patientIdThree?: string;
  /**
   * Field 6: patient name (`Last^First^Middle`). Present when at least one of the three parts
   * carries text, so a name with an empty last part is still read; absent when none does.
   */
  readonly name?: PatientName;
  /** Field 7: mother's maiden name, surfaced verbatim (a surname component; PHI). */
  readonly mothersMaidenName?: string;
  /** Field 8: birthdate (`YYYYMMDDHHMMSS`, precision-preserving; a truncated run sets `truncated`). */
  readonly birthDate?: AstmDate;
  /** Field 9: sex, surfaced raw (`M`/`F`/`U`/vendor value). */
  readonly sex?: string;
}

/**
 * The `O` (order) record: binds a result to a specimen.
 */
export interface OrderRecord extends RecordBase {
  readonly type: "O";
  /** Field 2: sequence number. */
  readonly seq?: string;
  /** Field 3: specimen / accession ID. */
  readonly specimenId?: string;
  /** Field 4: instrument specimen ID. */
  readonly instrumentSpecimenId?: string;
  /** Field 5: Universal Test ID (same caret structure as a result's). */
  readonly universalTestId?: UniversalTestId;
  /**
   * Field 6: priority, surfaced raw (e.g. `S` STAT, `R` routine, `A` ASAP). Vendor letters vary;
   * the code set is `[OSS-derived]` (the exact enumeration is in the paywalled CLSI LIS02-A2), so the
   * value is surfaced verbatim and **never mapped to a guessed meaning**.
   */
  readonly priority?: string;
  /**
   * Field 12: action code, surfaced raw (e.g. `C` cancel, `A` add, `N` new). The exact field index
   * (`~12`) and the code set are `[OSS-derived]` (paywalled): surfaced verbatim, never interpreted.
   */
  readonly actionCode?: string;
  /**
   * Field 26: report type, surfaced raw (e.g. `F` final, `P` preliminary, `X` cancel). The exact
   * field index (`~26`) and the code set are `[OSS-derived]` (paywalled): surfaced verbatim.
   */
  readonly reportType?: string;
}

/**
 * The `R` (result) record: the value itself.
 *
 * The raw safety-critical fields (value, `units`, `referenceRange`,
 * `abnormalFlags`, `resultStatus`) are always surfaced exactly as received.
 * The **modeled, fail-safe** semantics sit alongside them: `flag`
 * (Table 0078, `undefined` never coerced to normal), `status` (a `C`/`X` never
 * reads as active-final; an absent status is `unspecified`, never `final`), and
 * `range` (open/closed bounds surfaced verbatim, never fabricated). The raw
 * strings and the modeled views coexist: nothing is collapsed or reconciled.
 */
export interface ResultRecord extends RecordBase {
  readonly type: "R";
  /** Field 2: sequence number. */
  readonly seq?: string;
  /** Field 3: Universal Test ID (local code in component 4 is the primary identifier). */
  readonly universalTestId?: UniversalTestId;
  /**
   * Field 4: the measured value. In the ordinary single-component case this is the decoded scalar.
   * When the value field carried an *unescaped* component delimiter (an ambiguity), this is the
   * **full raw field text**, never a truncated component, and {@link ResultRecord.valueComponents}
   * plus an `ASTM_RECORD_AMBIGUOUS_VALUE_SPLIT` warning are also present.
   */
  readonly value?: string;
  /**
   * Field 4 split into components, present only when the value field carried an *unescaped* component
   * delimiter: i.e. it read as more than one component. Surfaced alongside the full raw value (and a
   * warning) so an ambiguous split is visible, never resolved silently.
   */
  readonly valueComponents?: readonly string[];
  /** Field 5: units (vendor free text; a missing unit is not defaulted). */
  readonly units?: string;
  /** Field 6: reference range, surfaced raw. */
  readonly referenceRange?: string;
  /**
   * Field 6: the reference range parsed into low/high (or open-ended) bounds, present only when the
   * field carried a value. An unparseable range is `kind: "unparsed"` with the raw text preserved and
   * **no bound fabricated**. Bounds are verbatim numeric text, never coerced to floats.
   */
  readonly range?: ReferenceRange;
  /** Field 7: abnormal flags, surfaced raw (HL7 Table 0078 values). */
  readonly abnormalFlags?: string;
  /**
   * Field 7: the abnormal flag interpreted against HL7 Table 0078, present only when the field
   * carried a value. An unrecognized flag is `{ recognized: false, meaning: "undefined" }`, surfaced,
   * never dropped, and **never coerced to `normal`**.
   */
  readonly flag?: AbnormalFlag;
  /** Field 9: result status, surfaced raw (`F`/`C`/`X`/…). */
  readonly resultStatus?: string;
  /**
   * Field 9: the modeled result status. **Always present** (an absent field yields a typed
   * `unspecified`, never assumed `final`), so `status.isActiveFinal` is always a reliable boolean: it
   * is `true` only for a plain `F`, and `false` for a correction (`C`), a cancellation (`X`), a
   * partial/preliminary/pending, an absent, or an unrecognized status.
   */
  readonly status: ResultStatus;
  /** Field 11: operator. */
  readonly operator?: string;
  /** Field 12: test started timestamp. */
  readonly startedAt?: AstmDate;
  /** Field 13: test completed timestamp. */
  readonly completedAt?: AstmDate;
  /** Field 14: instrument identifier. */
  readonly instrument?: string;
}

/**
 * The `C` (comment) record: free-text context attached to a parent record.
 *
 * A comment is **attached by position** to the immediately-preceding `H`/`P`/`O`/`R` record
 * ({@link CommentRecord.parentIndex}); consecutive comments share that parent. **Fail-safe:** a
 * comment with no valid preceding parent is an **orphan**: it is attached to the message root
 * ({@link CommentRecord.attachedToRoot} `true`) and a value-free `ASTM_RECORD_ORPHAN_COMMENT` warning
 * fires, **never silently dropped**, so a comment carrying (e.g.) "QC / non-compliant" context can
 * never float away unnoticed.
 */
export interface CommentRecord extends RecordBase {
  readonly type: "C";
  /** Field 2: sequence number. */
  readonly seq?: string;
  /** Field 3: comment source (who/what produced it), surfaced verbatim. */
  readonly source?: string;
  /**
   * Field 4: the comment text, surfaced as the **full** field text (all components), never
   * truncated to the first component. The component structure is in {@link CommentRecord.textComponents}.
   */
  readonly text?: string;
  /**
   * Field 4: the comment text split into its decoded components (comment text is component-capable;
   * multiple components are a normal structured comment, **not** an ambiguity). Present only when the
   * field carried more than one component.
   */
  readonly textComponents?: readonly string[];
  /**
   * Field 5: comment type code, surfaced verbatim. **`[OSS-derived]`:** `I` (instrument) is the only
   * value seen in the permissively-licensed real transcripts; other values (e.g. `G`/`T`/`P`) are
   * defined only in the paywalled CLSI LIS02-A2 and are **not** interpreted here: the raw code is
   * surfaced, never mapped to a guessed meaning.
   */
  readonly commentType?: string;
  /**
   * The `recordIndex` of the `H`/`P`/`O`/`R` record this comment is attached to, or `undefined` when
   * the comment is an orphan attached to the message root (see {@link CommentRecord.attachedToRoot}).
   */
  readonly parentIndex?: number;
  /** `true` when no valid parent preceded: the comment is attached to the message root (and warned). */
  readonly attachedToRoot: boolean;
}

/**
 * The `Q` (Request Information) record: the host-query request.
 *
 * A `Q` record asks the LIS for information (e.g. outstanding orders for a
 * specimen); its **presence classifies the records it arrives in as a request,
 * never a result set**. {@link AstmMessage.classification} is folded over the
 * whole parsed stream, so a `Q` in any one message makes the whole stream read as
 * a host query; `classifyMessage(m.records)` classifies one message from
 * `messages()` on its own. Its safety-relevant
 * fields, the starting/ending range ID and the request-information status, are
 * surfaced **verbatim**; the field *positions* are the public ASTM E1394 layout,
 * but their internal structure and code meanings are **`[OSS-derived / paywalled]`**
 * and are therefore **never interpreted or guessed**.
 */
export interface QueryRecord extends RecordBase {
  /** Field 2: sequence number. */
  readonly seq?: string;
  readonly type: "Q";
  /**
   * Field 3: starting range ID number, surfaced as the **full** verbatim field text (never truncated
   * to a component). Its caret component structure (e.g. patient ID ^ specimen ID) is
   * **`[OSS-derived / paywalled]`**: the raw split is available via {@link RecordBase.fields}, but the
   * *meaning* of each component is **never** assigned here.
   */
  readonly startingRangeId?: string;
  /** Field 4: ending range ID number, surfaced verbatim (same `[OSS-derived]` caveat as field 3). */
  readonly endingRangeId?: string;
  /**
   * Field 5: Universal Test ID (the same caret structure as an `O`/`R` record's), recognized by
   * provenance only. When the field is the literal universal-query keyword, {@link QueryRecord.queriesAllTests}
   * is set instead: see its caveat.
   */
  readonly universalTestId?: UniversalTestId;
  /**
   * `true` when field 5 is the literal `ALL` universal-query keyword (case-insensitive). **`[OSS-derived
   * / paywalled]`:** the token is surfaced because it appears in the OSS references, but its exact
   * host-query *behavior* (which tests a bare `ALL` selects, and whether the vendor answers with a full
   * `H/P/O/L` or a `P/O`-only response) is paywalled and vendor-specific, **not decided here**.
   */
  readonly queriesAllTests: boolean;
  /**
   * Field 13: request-information status code(s), surfaced **verbatim**. The status code *set* is
   * **`[OSS-derived / paywalled]`**: with no publicly-groundable enumeration, this
   * parser recognizes **none** of them and interprets nothing, every present status is surfaced raw
   * and flagged with a value-free `ASTM_RECORD_UNINTERPRETED_QUERY_STATUS` warning. Never mapped to a
   * guessed meaning.
   */
  readonly requestInformationStatus?: string;
}

/**
 * The `M` (manufacturer) record: vendor-defined free-form data
 * (QC / calibration / maintenance), surfaced **VERBATIM** and **never interpreted
 * into typed clinical fields**.
 *
 * Interpreting a vendor `M` record as clinical data would be a fabrication, so
 * this record carries **no typed accessors at all**: the exact wire text is in
 * {@link ManufacturerRecord.rawLine} (byte-preserving) and the tokenized tree in
 * {@link RecordBase.fields}. Nothing is parsed into a value, a code, or a unit.
 */
export interface ManufacturerRecord extends RecordBase {
  readonly type: "M";
  /**
   * The record's exact wire text (terminator excluded), preserved byte-for-byte.
   *
   * Emit reproduces these bytes exactly whenever a reader using the delimiters being
   * emitted against would recover the fields this record models: always the case when
   * the record is already in those delimiters, and also when it carries no delimiter
   * either set would split on. Otherwise the record is re-encoded from
   * {@link RecordBase.fields}, so the row can never go out in delimiters the header does
   * not declare. To change a value, edit `fields`; editing this string does not change a field.
   */
  readonly rawLine: string;
}

/**
 * The `S` (scientific) record: vendor-defined free-form data, surfaced
 * **VERBATIM** and **never interpreted into typed clinical fields** (same posture
 * as {@link ManufacturerRecord}).
 */
export interface ScientificRecord extends RecordBase {
  readonly type: "S";
  /**
   * The record's exact wire text (terminator excluded), preserved byte-for-byte.
   *
   * Emit reproduces these bytes exactly whenever a reader using the delimiters being
   * emitted against would recover the fields this record models: always the case when
   * the record is already in those delimiters, and also when it carries no delimiter
   * either set would split on. Otherwise the record is re-encoded from
   * {@link RecordBase.fields}, so the row can never go out in delimiters the header does
   * not declare. To change a value, edit `fields`; editing this string does not change a field.
   */
  readonly rawLine: string;
}

/**
 * The `L` (terminator) record: closes a message.
 */
export interface TerminatorRecord extends RecordBase {
  readonly type: "L";
}

/**
 * Any record whose type letter is not modeled (a genuinely unknown letter).
 * `H`/`P`/`O`/`R`/`C`/`Q`/`M`/`S`/`L` are all modeled; anything else is surfaced
 * with its raw fields intact and flagged with an
 * `ASTM_RECORD_UNKNOWN_TYPE` warning, never dropped.
 *
 * **One of these may be a header.** Message grouping decides where a message
 * starts by reading the type letter, so a header the reader could not recognize
 * arrives here instead, opens no message, and the messages either side of it are
 * grouped as one. Check `rawType` before trusting a split.
 *
 * **And one of these may be a `Q`.** Classification counts type letters too, so
 * records that include an unsupported one are classified `indeterminate` unless a
 * `Q` was read outright. On {@link AstmMessage.classification} that is every
 * record in the stream, so one unsupported record in any message withholds the
 * kind for the whole stream: see {@link AstmMessageClassification.hasUnrecognized}.
 *
 * **A header that arrives here also failed to re-scope the delimiters.** The
 * records after it are read with the set already in force, and where that set is
 * not theirs they do not split at all, which is reported per record as
 * `ASTM_RECORD_FIELDS_UNSEPARATED`.
 */
export interface UnsupportedRecord extends RecordBase {
  readonly type: "unsupported";
  /** The raw type letter as it appeared on the wire. */
  readonly rawType: string;
}

/** The discriminated union of every parsed record. */
export type AstmRecord =
  | HeaderRecord
  | PatientRecord
  | OrderRecord
  | ResultRecord
  | CommentRecord
  | QueryRecord
  | ManufacturerRecord
  | ScientificRecord
  | TerminatorRecord
  | UnsupportedRecord;

/**
 * How the host-query flow classifies a set of records: one message's under
 * `classifyMessage(m.records)`, the whole stream's on {@link AstmMessage.classification}.
 *
 * - `host-query` (the records include at least one `Q`): it is a **request
 *   for information**, and **must never be read as a result set** (the load-bearing
 *   safety distinction of this layer). `Q` **dominates**: a `Q` present classifies
 *   the records as a request even if a result record is also present (an anomaly,
 *   separately warned), so a `Q`-bearing message is never silently treated as a
 *   result upload.
 * - `results` (no `Q`, at least one `R` result record): a result upload / response.
 * - `orders` (no `Q`, no `R`, at least one `O` order record): an order download,
 *   or a query response before results are attached.
 * - `indeterminate`: none of the above (e.g. header + terminator only). Not
 *   guessed into one of the other kinds.
 */
export type AstmMessageKind = "host-query" | "results" | "orders" | "indeterminate";

/**
 * The host-query classification of a set of records. `isHostQueryRequest` is the
 * single boolean a consumer should gate on before treating records as results: it
 * is `true` **iff** a `Q` record is present among the records classified.
 *
 * Which records those are depends on where it comes from. On
 * {@link AstmMessage.classification} it is folded over **every record in the
 * stream**, not one message: a stream carrying several `H` … `L` messages gets one
 * classification, so a `Q` in any message makes the whole stream read as a host
 * query. `classifyMessage(m.records)`, on a message from `messages()`, gives
 * that one message's classification.
 *
 * @example
 * ```ts
 * import { parseAstmRecords } from "@cosyte/astm";
 * const req = parseAstmRecords("H|\\^&\rP|1\rQ|1|^SPEC-7||ALL\rL|1\r");
 * req.classification.kind;               // "host-query"
 * req.classification.isHostQueryRequest; // true, never read its records as results
 * ```
 */
export interface AstmMessageClassification {
  /**
   * The kind of the records classified.
   *
   * `indeterminate` also covers records the reader declines to classify: when
   * {@link AstmMessageClassification.hasUnrecognized} is `true` and no `Q` was read, the kind is
   * withheld rather than guessed, because the unreadable letter may have been that `Q`. The `has*`
   * flags below stay truthful in that case, so a caller that wants the raw counts still has them.
   */
  readonly kind: AstmMessageKind;
  /** At least one `Q` (request-information) record is present. */
  readonly hasQuery: boolean;
  /** At least one `R` (result) record is present. */
  readonly hasResults: boolean;
  /** At least one `O` (order) record is present. */
  readonly hasOrders: boolean;
  /**
   * At least one record's type letter was **not recognized** (an
   * {@link UnsupportedRecord}), so the letter counts above are known to be incomplete.
   *
   * Any of them may have been a `Q`, which is why records that include one are classified
   * `indeterminate` unless a `Q` was read outright. `ASTM_RECORD_UNKNOWN_TYPE` reports the same
   * condition on {@link AstmMessage.warnings}.
   */
  readonly hasUnrecognized: boolean;
  /**
   * `true` **iff** `kind === "host-query"` (a `Q` record was read), the safety surface: gate on this
   * before treating records as results, so a query is never misread as a result upload.
   *
   * `false` is **not** a warrant that the records are a result set. Read `kind` for that: it is
   * `indeterminate` whenever the reader could not account for every type letter.
   */
  readonly isHostQueryRequest: boolean;
}

/**
 * A parsed ASTM message: the header, the ordered records (the header is also
 * `records[0]`), the resolved delimiters, and the accumulated warnings.
 *
 * @example
 * ```ts
 * import { parseAstmRecords } from "@cosyte/astm";
 * const msg = parseAstmRecords("H|\\^&\rL|1\r");
 * msg.header.delimiters.field; // "|"
 * msg.records.length;          // 2
 * ```
 */
export interface AstmMessage {
  /** The **first** header in the stream. A multi-header stream's later headers are in {@link AstmMessage.records}. */
  readonly header: HeaderRecord;
  readonly records: readonly AstmRecord[];
  /**
   * The delimiters the **first** header declared.
   *
   * A stream may carry several messages (`H` … `L`), and a later header may declare a different set,
   * which is honored from that header onward. So this is not necessarily the set every record was
   * read with: each header reports its own on {@link HeaderRecord.delimiters}, and a change is
   * flagged `ASTM_RECORD_DELIMITERS_REDECLARED`.
   */
  readonly delimiters: Delimiters;
  /**
   * The host-query classification of the **whole stream**: whether its records make a request
   * (`Q` present), a result upload, an order download, or indeterminate. Gate on
   * {@link AstmMessageClassification.isHostQueryRequest} before reading records as results.
   *
   * It is folded over every record, not per message, and it does not throw on a multi-message
   * stream. A `Q` in one message makes the whole stream read as a host query, and a stream that
   * also carries results anywhere raises `ASTM_RECORD_AMBIGUOUS_MESSAGE_KIND`. Classify each
   * message on its own with `classifyMessage(m.records)` over `messages()`.
   */
  readonly classification: AstmMessageClassification;
  readonly warnings: readonly AstmRecordWarning[];
  /**
   * The vendor profile that was active for this parse, when one applied: its
   * `name` and resolved `lineage` (attribution only; the profile object itself is
   * not embedded). Absent when no profile applied. A profile that tolerated a
   * deviation shows up as an `ASTM_PROFILE_QUIRK_APPLIED` entry in {@link AstmMessage.warnings}, not
   * here.
   */
  readonly profile?: { readonly name: string; readonly lineage: readonly string[] };
}

/**
 * Options for {@link parseAstmRecords}. Lenient by default (Postel's Law).
 */
export interface AstmParseOptions {
  /**
   * When `true`, throw an `AstmParseError` at the first Tier-2 deviation, with that
   * warning's code and position, instead of accumulating a warning. Off by default. A deviation a profile
   * *expected* (an `ASTM_PROFILE_QUIRK_APPLIED`) does **not** escalate: it is known,
   * benign, and still recorded.
   */
  readonly strict?: boolean;
  /**
   * An active vendor {@link AstmProfile}. Its quirk tolerances downgrade the
   * deviations it *expects* to `ASTM_PROFILE_QUIRK_APPLIED` warnings (values are never
   * altered). An explicit profile wins over the process-scoped default
   * ({@link setDefaultAstmProfile}); pass `null` to opt out of the default for a
   * single call. Omit to use the default, or no profile when none is registered.
   */
  readonly profile?: AstmProfile | null;
}
