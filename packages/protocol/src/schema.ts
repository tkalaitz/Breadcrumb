import { z } from "zod";

const count = () => z.number().int().nonnegative();
const timestamp = () => z.number().int().nonnegative();
export const Hex32Schema = z.string().regex(/^[0-9a-f]{64}$/, "Expected a 32-byte lowercase hex string");

// ---------------------------------------------------------------------------
// Edit events
// ---------------------------------------------------------------------------

export const SOURCES = [
  "typed", // single-character insertText
  "burst", // multi-character insertText not from the clipboard (OS dictation, text expanders, ...)
  "dictation", // Breadcrumb's built-in dictation button
  "ime", // input method composition commit
  "autocorrect", // insertReplacementText (spellcheck, autocorrect)
  "replace", // the writer's own find-and-replace
  "block", // several characters at once whose origin wasn't recorded (imported edit history, e.g. Google Docs)
  "paste-internal", // paste of text copied or cut from this document
  "paste-external", // any other paste or drop
  "delete", // deletions (Backspace, Delete, cut, selection removal)
  "undo",
  "redo",
  "format", // structural change with no text delta
] as const;
export const SourceSchema = z.enum(SOURCES);
export type Source = z.infer<typeof SourceSchema>;

/** One change to the document's plain-text projection. Positions are UTF-16 code-unit offsets. */
export const EditEventSchema = z.strictObject({
  v: z.literal(1),
  seq: count(),
  t: timestamp(),
  pos: count(),
  del: count(),
  ins: z.string(),
  src: SourceSchema,
});
export type EditEvent = z.infer<typeof EditEventSchema>;

// ---------------------------------------------------------------------------
// Annotations and AI disclosure
// ---------------------------------------------------------------------------

export const ANNOTATION_KINDS = ["quotation", "my-own-notes", "assistive-tool", "ai-assisted", "other"] as const;
export const AnnotationSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(ANNOTATION_KINDS),
  note: z.string().optional(),
  citation: z.string().optional(),
  /** Inclusive range of event sequence numbers this annotation describes. */
  seqs: z.tuple([count(), count()]),
});
export type Annotation = z.infer<typeof AnnotationSchema>;

/** Placeholder tiers; see SPEC open question 1. */
export const POLICY_TIERS = ["none", "limited", "permitted-with-disclosure", "open"] as const;
export type PolicyTier = (typeof POLICY_TIERS)[number];

export const AI_TASKS = [
  "brainstorming",
  "outlining",
  "research",
  "feedback-on-draft",
  "grammar-proofreading",
  "translation",
  "drafting-text",
  "other",
] as const;
export type AiTask = (typeof AI_TASKS)[number];

export const DisclosureSchema = z.strictObject({
  policyTier: z.enum(POLICY_TIERS),
  usedAI: z.boolean(),
  tasks: z.array(z.enum(AI_TASKS)),
  tools: z.array(z.strictObject({ name: z.string().min(1), notes: z.string().optional() })),
  reflection: z.string().optional(),
});
export type Disclosure = z.infer<typeof DisclosureSchema>;

// ---------------------------------------------------------------------------
// Proof bundle (.bpt.json)
// ---------------------------------------------------------------------------

export const PublicKeyJwkSchema = z.strictObject({
  kty: z.literal("OKP"),
  crv: z.literal("Ed25519"),
  x: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export type PublicKeyJwk = z.infer<typeof PublicKeyJwkSchema>;

export const SessionSummarySchema = z.strictObject({
  index: count(),
  start: timestamp(),
  end: timestamp(),
  added: count(),
  deleted: count(),
  elided: z.boolean(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const SignedPayloadSchema = z.strictObject({
  format: z.literal("breadcrumb/bundle"),
  version: z.literal(1),
  assignmentId: z.string().min(1),
  submission: z.strictObject({ number: z.number().int().positive(), previousRoot: Hex32Schema.optional() }),
  /** ISO 8601, from the writer's device clock (not independently anchored). */
  sealedAt: z.string(),
  finalTextHash: Hex32Schema,
  merkleRoot: Hex32Schema,
  sessionSummaries: z.array(SessionSummarySchema).min(1),
  annotations: z.array(AnnotationSchema),
  disclosure: DisclosureSchema,
  signer: z.strictObject({ publicKeyJwk: PublicKeyJwkSchema, displayName: z.string() }),
});
export type SignedPayload = z.infer<typeof SignedPayloadSchema>;

/** Document text at a checkpoint: known text, or a run of hidden characters written in a private session. */
export const SegmentSchema = z.union([
  z.strictObject({ text: z.string() }),
  z.strictObject({ hidden: z.number().int().positive() }),
]);
export type Segment = z.infer<typeof SegmentSchema>;

export const RevealedSessionSchema = z.strictObject({
  index: count(),
  start: timestamp(),
  end: timestamp(),
  startHash: Hex32Schema,
  endHash: Hex32Schema,
  salt: Hex32Schema,
  events: z.array(EditEventSchema).min(1),
  /** Present when the previous session is private: the document at the start of this session. */
  checkpoint: z.array(SegmentSchema).optional(),
});
export type RevealedSession = z.infer<typeof RevealedSessionSchema>;

export const ElidedSessionSchema = z.strictObject({
  index: count(),
  elided: z.literal(true),
  leafHash: Hex32Schema,
  start: timestamp(),
  end: timestamp(),
});
export type ElidedSession = z.infer<typeof ElidedSessionSchema>;

export const BundleSessionSchema = z.union([ElidedSessionSchema, RevealedSessionSchema]);
export type BundleSession = z.infer<typeof BundleSessionSchema>;

export const BundleSchema = z.strictObject({
  payload: SignedPayloadSchema,
  signature: z.string().regex(/^[A-Za-z0-9_-]+$/),
  finalText: z.string(),
  finalDoc: z.unknown().optional(),
  sessions: z.array(BundleSessionSchema).min(1),
  /** Reserved for RFC 3161 / OpenTimestamps anchors. */
  anchors: z.array(z.unknown()),
});
export type Bundle = z.infer<typeof BundleSchema>;

export function isElided(s: BundleSession): s is ElidedSession {
  return "elided" in s;
}

// ---------------------------------------------------------------------------
// Feedback (.bpf.json)
// ---------------------------------------------------------------------------

export const CommentAnchorSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("text"),
    quote: z.string(),
    prefix: z.string(),
    suffix: z.string(),
    from: count(),
    to: count(),
  }),
  z.strictObject({ type: z.literal("process"), sessionIndex: count(), seq: count().optional() }),
  z.strictObject({ type: z.literal("general") }),
]);
export type CommentAnchor = z.infer<typeof CommentAnchorSchema>;

export const CommentSchema = z.strictObject({
  id: z.string().min(1),
  author: z.strictObject({ role: z.enum(["reviewer", "student"]), name: z.string() }),
  anchor: CommentAnchorSchema,
  body: z.string().min(1),
  createdAt: z.string(),
  parentId: z.string().optional(),
  resolved: z.boolean().optional(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const RubricScoreSchema = z.strictObject({
  criterionId: z.string().min(1),
  level: z.string().min(1),
  note: z.string().optional(),
});
export type RubricScore = z.infer<typeof RubricScoreSchema>;

export const FeedbackSchema = z.strictObject({
  format: z.literal("breadcrumb/feedback"),
  version: z.literal(1),
  bundleRoot: Hex32Schema,
  reviewer: z.strictObject({ name: z.string(), publicKeyJwk: PublicKeyJwkSchema }),
  comments: z.array(CommentSchema),
  rubric: z.array(RubricScoreSchema).optional(),
  summary: z.string().optional(),
  returnedAt: z.string(),
  signature: z.string().regex(/^[A-Za-z0-9_-]+$/),
});
export type Feedback = z.infer<typeof FeedbackSchema>;
export type UnsignedFeedback = Omit<Feedback, "signature">;

// ---------------------------------------------------------------------------
// Assignment (.bpa.json)
// ---------------------------------------------------------------------------

export const RubricCriterionSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  levels: z
    .array(z.strictObject({ id: z.string().min(1), label: z.string().min(1), description: z.string().optional() }))
    .min(1),
});
export type RubricCriterion = z.infer<typeof RubricCriterionSchema>;

export const AssignmentSchema = z.strictObject({
  format: z.literal("breadcrumb/assignment"),
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1),
  prompt: z.string(),
  policyTier: z.enum(POLICY_TIERS),
  rubric: z.array(RubricCriterionSchema),
  createdAt: z.string(),
});
export type Assignment = z.infer<typeof AssignmentSchema>;
