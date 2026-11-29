/**
 * Public entry point for the `@cosyte/astm` package: the ASTM/CLSI-LIS02
 * **record** layer.
 *
 * The north star: hand a de-framed ASTM record stream to {@link parseAstmRecords}
 * and pull a result's value, units, and flag out in one line. Parsing is lenient
 * (vendor quirks become typed warnings, never silent loss) and, the whole point,
 * **never returns a confident wrong value**. Delimiters are read from each header,
 * embedded escapes are decoded before a value is split, the practice- and
 * laboratory-assigned patient IDs stay distinct, and every deviation is a stable,
 * value-free warning. Result flag/status semantics, patient/order identity
 * depth + the `C` comment record + partial-timestamp hardening, and the
 * request-information (`Q`) record + host-query classification + verbatim `M`/`S`
 * records are all modeled: the **record-content layer is now feature-complete**.
 *
 * A parsed model is a whole record **stream**, and a stream may carry several `H` … `L`
 * messages. {@link messages} splits it into them, so a patient and a result are only ever
 * paired inside the message that carried both; the flat extractors ({@link patient},
 * {@link results}, …) read the whole stream and therefore **refuse** one they cannot answer
 * for, with an {@link AstmAmbiguousStreamError}, rather than answering across patients.
 *
 * The E1381/CLSI-LIS01 **framing** layer lives alongside the record layer and
 * shares nothing but the payload boundary: {@link decodeAstmFrames} decodes a framed
 * byte stream (`<STX> FN text <ETB|ETX> CS <CR><LF>`) into frames + reassembled
 * record bytes: verifying the modulo-256 checksum (a bad frame is surfaced
 * untrusted, never merged), tracking frame-number sequencing (a gap is never
 * silently bridged), and reassembling the 240-byte-limited multi-frame records.
 * {@link parseFramedAstm} composes the two layers at the edge.
 *
 * The LTP **protocol** layer sits above the frame codec: {@link detectFraming}
 * auto-detects the transport reality from the stream's leading byte, framed
 * (serial / cobas 4800 / Iguana) vs raw (cobas b121, framing dropped).
 * {@link ltpReduce} is a **pure, socket-free** receiver-side state machine over
 * `ENQ`/`ACK`/`NAK`/`EOT` + frame-received events. The consumer owns the wire; the
 * reducer decides. Its inviolable rule mirrors `mllp`'s ACK-failsafe: a frame the
 * codec did not vouch for is answered with `NAK`, **never** a fabricated positive
 * `ACK`, and never merged into a record, a `NAK` drives retransmit, not acceptance.
 *
 * The **emit** half is the conservative inverse of the record and framing layers.
 * {@link buildAstmMessage} constructs records from typed caller input, emitting only
 * the values the caller supplied; {@link serializeAstmRecords} writes them out with the
 * canonical `H|\^&` delimiters by default, re-escaping every embedded delimiter in a
 * decoded component leaf (every record type is emitted from its decoded `fields`, except that
 * `M`/`S` bytes pass through untouched when they already read correctly under the emit set, so
 * an edit to the model is reflected on emit and the whole stream goes out in the one
 * delimiter set the header declares); {@link composeAstmFrames} wraps them into frames whose
 * modulo-256 checksum is
 * computed rather than accepted; and {@link serializeFramedAstm} composes the last two.
 * The protocol layer has no emit inverse by design: {@link ltpReduce} returns the actions
 * to take, and the consumer owns the wire.
 */

/**
 * Library version string, kept in lockstep with `package.json#version`.
 *
 * Changesets owns the bump and rewrites `package.json` only, so the release `version` script runs
 * `cosyte-process sync-version` to rewrite this declaration in the same commit, and
 * `test/sanity.test.ts` compares the two so a skipped sync goes red instead of shipping a version
 * string that lies.
 *
 * @example
 * ```ts
 * import { VERSION } from "@cosyte/astm";
 * console.log(VERSION);
 * ```
 */
export const VERSION: string = "0.1.9";

export { parseAstmRecords, AstmStrictError, attachComments } from "./records/parse.js";
export {
  serializeAstmRecords,
  serializeAstmRecord,
  serializeField,
  encodeComponent,
  AstmSerializeError,
  ASTM_SERIALIZE_ERROR_CODES,
} from "./records/serialize.js";
export type { AstmSerializeErrorCode } from "./records/serialize.js";
export { buildAstmMessage } from "./records/build.js";
export type {
  AstmRecordInput,
  MessageInput,
  HeaderInput,
  PatientInput,
  PatientNameInput,
  OrderInput,
  ResultInput,
  CommentInput,
  QueryInput,
  VerbatimInput,
} from "./records/build.js";
export { results, patient, orders, comments, commentsFor, query } from "./records/extractors.js";
export { messages, AMBIGUOUS_CODES, AstmAmbiguousStreamError } from "./records/messages.js";
export type { AstmStreamMessage, AmbiguousCode } from "./records/messages.js";
export { classifyMessage } from "./records/host-query.js";
export { fieldScalar, tokenizeHeader, tokenizeRecord } from "./records/tokenize.js";
export {
  ABNORMAL_FLAG_CODES,
  interpretAbnormalFlag,
  interpretResultStatus,
  parseReferenceRange,
} from "./records/result-semantics.js";
export type {
  AbnormalFlag,
  AbnormalFlagCode,
  AbnormalFlagMeaning,
  ReferenceRange,
  ReferenceRangeKind,
  ResultStatus,
  ResultStatusCode,
  ResultStatusMeaning,
} from "./records/result-semantics.js";
export {
  ABNORMAL_FLAG_VOCABULARY,
  RESULT_STATUS_VOCABULARY,
  describeVocabulary,
} from "./common/vocabulary.js";
export type {
  NamedVocabulary,
  UnattributedVocabulary,
  VocabularyAttribution,
} from "./common/vocabulary.js";
export type {
  AstmField,
  AstmMessage,
  AstmMessageClassification,
  AstmMessageKind,
  AstmParseOptions,
  AstmRecord,
  HeaderRecord,
  PatientRecord,
  PatientName,
  OrderRecord,
  ResultRecord,
  CommentRecord,
  QueryRecord,
  ManufacturerRecord,
  ScientificRecord,
  TerminatorRecord,
  UnsupportedRecord,
} from "./records/types.js";

export { ASTM_FATAL_CODES, FATAL_CODES, AstmParseError } from "./common/errors.js";
export type { AstmFatalCode, FatalCode } from "./common/errors.js";
export {
  ASTM_WARNING_CODES,
  WARNING_CODES,
  unknownRecordType,
  fieldsUnseparated,
  nonStandardDelimiters,
  unknownEscapeSequence,
  unpairedEscapeCharacter,
  ambiguousValueSplit,
  undefinedAbnormalFlag,
  undefinedResultStatus,
  unparseableReferenceRange,
  unitsAbsent,
  orphanComment,
  partialTimestamp,
  uninterpretedQueryStatus,
  ambiguousMessageKind,
  delimitersRedeclared,
  delimiterRoleCollision,
  delimiterSwallowedByEscape,
  ambiguousEscapeAlignment,
  alignmentShiftedComponents,
  alignmentShiftedFields,
  alignmentTruncatedField,
  unreadableRedeclaration,
  profileQuirkApplied,
} from "./common/warnings.js";
export type { AstmWarningCode, WarningCode, AstmRecordWarning } from "./common/warnings.js";
export type { AstmPosition } from "./common/position.js";

export {
  CANONICAL_DELIMITERS,
  readDelimiters,
  readDelimiterDeclaration,
  isNonStandard,
  hasCollidingRoles,
} from "./common/delimiters.js";
export type {
  Delimiters,
  DelimiterReadResult,
  DelimiterDeclarationFault,
} from "./common/delimiters.js";
export { decodeEscapes, splitEscapeAware } from "./common/escapes.js";
export type {
  UnknownEscapeSink,
  UnpairedEscapeSink,
  SwallowedDelimiterSink,
  AmbiguousAlignmentSink,
  ShiftedComponentsSink,
  ShiftedFieldsSink,
  TruncatedFieldSink,
} from "./common/escapes.js";
export { parseAstmDate, astmDateToLocalISO } from "./common/dates.js";
export type { AstmDate, AstmDatePrecision } from "./common/dates.js";
// The shared @cosyte conversion surface, beside the repo-native renderer above.
// Same names, same shapes and the same timezone rule in every @cosyte parser, so
// a consumer importing two of them aliases rather than relearns.
export { toObject, toISO, toDate } from "./common/date-conversion.js";
export type { DateParts, ToDateOptions } from "./common/date-conversion.js";
export { recognizeUniversalTestId, primaryCode } from "./common/coding-system.js";
export type { UniversalTestId, UniversalTestIdProvenance } from "./common/coding-system.js";
export { deepFreeze } from "./common/freeze.js";

// ── The vendor profile system: the engine + registry + tolerance transform ──
// `defineAstmProfile` builds an immutable, provenance-backed profile with a
// safety gate enforced both at definition time and again when a warning would be
// downgraded (a profile can never tolerate a safety-critical
// deviation, and never alters an extracted value: it only re-badges an expected
// warning to PROFILE_QUIRK_APPLIED and can force the raw-vs-framed transport). The
// built-in registry ships `default` + the corpus-grounded `referenceCorpus`; named
// vendor profiles wait for a public, vendor-attributed quirk document, and the engine
// fully supports them.
export {
  defineAstmProfile,
  AstmProfileDefinitionError,
  astmProfiles,
  getAstmProfile,
  listAstmProfiles,
  setDefaultAstmProfile,
  getDefaultAstmProfile,
  applyAstmProfile,
  applyAstmProfileToWarnings,
  resolveProfileTransport,
  SAFETY_CRITICAL_CODES,
  TOLERABLE_CODES,
  ALL_ASTM_WARNING_CODES,
  isSafetyCriticalCode,
} from "./profiles/index.js";
export type {
  AstmProfile,
  DefineAstmProfileOptions,
  AstmQuirkTolerance,
  AstmQuirkMatch,
  AstmProfileProvenance,
  AnyAstmWarningCode,
} from "./profiles/index.js";

// ── The terminology layer: LIVD-aware LOINC recognition (bring-your-own) ──
// `@cosyte/astm` bundles no LOINC/SNOMED/LIVD data: LOINC is © Regenstrief
// (redistributable only with its attribution notice) and the public CDC LIVD file is
// SARS-CoV-2-specific and carries separately-licensed SNOMED: not a general public-domain
// catalog. So a consumer supplies their own IICC LIVD catalog (`defineLivdCatalog`) and
// `applyLivd` produces an additive, advisory LOINC annotation layer that never mutates the
// raw code/value and never guesses a LOINC: an unmapped/ambiguous code surfaces as such.
export {
  defineLivdCatalog,
  applyLivd,
  lookupLivdForRecord,
  LIVD_WARNING_CODES,
  LIVD_CATALOG_IDENTITY_UNDECLARED,
  livdUnmappedCode,
  livdAmbiguousMapping,
  livdCatalogMissingLoincVersion,
} from "./terminology/index.js";
export type {
  LivdCatalog,
  LivdEntry,
  LivdLookup,
  LivdCandidate,
  LivdPublication,
  LivdUnitComparison,
  LivdAmbiguityReason,
  LivdAnnotation,
  LivdMapping,
  LivdResult,
  AstmLivdWarning,
  AstmLivdCatalogWarning,
  LivdCatalogIdentity,
  LivdWarningCode,
} from "./terminology/index.js";

// ── The LTP protocol layer: transport detection + pure session reducer ──
export { detectFraming } from "./ltp/transport.js";
export type { AstmFraming, DetectFramingOptions, DetectFramingResult } from "./ltp/transport.js";
export { ltpInitialState, ltpReduce } from "./ltp/reducer.js";
export {
  LTP_WARNING_CODES,
  ltpAmbiguousTransport,
  ltpUnexpectedEvent,
  ltpFrameRejected,
} from "./ltp/warnings.js";
export type { LtpWarningCode, AstmLtpWarning } from "./ltp/warnings.js";
export {
  ENQ as ASTM_ENQ,
  ACK as ASTM_ACK,
  NAK as ASTM_NAK,
  EOT as ASTM_EOT,
} from "./ltp/constants.js";
export type { LtpPhase, LtpState, LtpEvent, LtpAction, LtpTransition } from "./ltp/types.js";

// ── The E1381 / CLSI-LIS01 framing layer ──
export { decodeAstmFrames } from "./frames/decode.js";
export {
  composeAstmFrames,
  AstmFrameEncodeError,
  ASTM_FRAME_ENCODE_ERROR_CODES,
} from "./frames/encode.js";
export type { AstmFrameEncodeErrorCode, ComposeFramesOptions } from "./frames/encode.js";
export { parseFramedAstm, serializeFramedAstm } from "./frames/compose.js";
export type { FramedAstmResult } from "./frames/compose.js";
export { computeChecksum, toChecksumHex, parseChecksumHex } from "./frames/checksum.js";
export { AstmFrameStrictError } from "./frames/errors.js";
export {
  FRAME_WARNING_CODES,
  frameBadChecksum,
  frameSequenceGap,
  frameUnterminated,
  frameOversize,
} from "./frames/warnings.js";
export type { FrameWarningCode, AstmFrameWarning } from "./frames/warnings.js";
export type { AstmFramePosition } from "./frames/position.js";
export type {
  AstmFrame,
  FrameChecksum,
  FrameTerminator,
  FrameOptions,
  DecodeAstmFramesResult,
} from "./frames/types.js";
