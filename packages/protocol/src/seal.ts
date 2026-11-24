import { canonicalize } from "./jcs";
import { merkleRoot } from "./merkle";
import {
  EditEventSchema,
  type Annotation,
  type Bundle,
  type BundleSession,
  type Disclosure,
  type EditEvent,
  type Segment,
  type SessionSummary,
  type SignedPayload,
} from "./schema";
import { buildSessionRecords, sessionLeafHash, type SessionRecord } from "./sessions";
import { signMessage, type SigningKey } from "./signing";
import { textHash } from "./hash";
import { countChanges } from "./text";

export class SealError extends Error {
  override name = "SealError";
}

export interface SealInput {
  assignmentId: string;
  submission?: { number: number; previousRoot?: string };
  events: readonly EditEvent[];
  annotations?: readonly Annotation[];
  disclosure: Disclosure;
  signer: SigningKey & { displayName: string };
  /** Indices of sessions to keep private. The last session cannot be private. */
  redact?: readonly number[];
  sealedAt?: Date;
  finalDoc?: unknown;
  gapMs?: number;
  /** Reuse salts from an earlier seal so the Merkle root stays stable across redaction choices. */
  salts?: readonly string[];
}

/** Everything the writer keeps locally: the full record, from which any private session can later be revealed. */
export interface PrivateRecord {
  merkleRoot: string;
  finalText: string;
  sessions: SessionRecord[];
}

export interface SealResult {
  bundle: Bundle;
  record: PrivateRecord;
}

export async function seal(input: SealInput): Promise<SealResult> {
  if (input.events.length === 0) throw new SealError("There's nothing to seal yet. Write something first.");
  for (const e of input.events) {
    const parsed = EditEventSchema.safeParse(e);
    if (!parsed.success) throw new SealError(`Event ${e.seq} is malformed.`);
  }

  const { records, finalText } = buildSessionRecords(input.events, { gapMs: input.gapMs, salts: input.salts });
  const redact = new Set(input.redact ?? []);
  for (const i of redact) {
    if (!Number.isInteger(i) || i < 0 || i >= records.length) throw new SealError(`There is no session ${i} to make private.`);
  }
  if (redact.has(records.length - 1)) {
    throw new SealError("The last session can't be private, because it produces the submitted text.");
  }

  const root = merkleRoot(records.map(sessionLeafHash));
  const sessionSummaries: SessionSummary[] = records.map((r) => ({
    index: r.index,
    start: r.start,
    end: r.end,
    ...countChanges(r.events),
    elided: redact.has(r.index),
  }));

  const payload: SignedPayload = {
    format: "breadcrumb/bundle",
    version: 1,
    assignmentId: input.assignmentId,
    submission: input.submission ?? { number: 1 },
    sealedAt: (input.sealedAt ?? new Date()).toISOString(),
    finalTextHash: textHash(finalText),
    merkleRoot: root,
    sessionSummaries,
    annotations: [...(input.annotations ?? [])],
    disclosure: input.disclosure,
    signer: { publicKeyJwk: input.signer.publicKeyJwk, displayName: input.signer.displayName },
  };
  const signature = await signMessage(input.signer.privateKey, canonicalize(payload));

  const checkpoints = computeCheckpoints(records, redact);
  const sessions: BundleSession[] = records.map((r) =>
    redact.has(r.index)
      ? { index: r.index, elided: true, leafHash: sessionLeafHash(r), start: r.start, end: r.end }
      : {
          index: r.index,
          start: r.start,
          end: r.end,
          startHash: r.startHash,
          endHash: r.endHash,
          salt: r.salt,
          events: r.events,
          ...(checkpoints.has(r.index) ? { checkpoint: checkpoints.get(r.index) } : {}),
        },
  );

  const bundle: Bundle = {
    payload,
    signature,
    finalText,
    ...(input.finalDoc === undefined ? {} : { finalDoc: input.finalDoc }),
    sessions,
    anchors: [],
  };
  return { bundle, record: { merkleRoot: root, finalText, sessions: records } };
}

/**
 * For each revealed session that follows a private one, the document as it stood at the start of that session.
 * Characters written in a private session are hidden unless they survive into the submitted text
 * (which is revealed anyway). Replay stays possible because hidden characters keep their positions.
 */
function computeCheckpoints(records: readonly SessionRecord[], redact: ReadonlySet<number>): Map<number, Segment[]> {
  const originSession: number[] = [];
  let ids: number[] = [];
  let chars: string[] = [];
  const snapshots = new Map<number, { ids: number[]; chars: string[] }>();

  for (const r of records) {
    if (r.index > 0 && redact.has(r.index - 1) && !redact.has(r.index)) {
      snapshots.set(r.index, { ids, chars });
    }
    for (const e of r.events) {
      const newIds = e.ins.split("").map(() => originSession.push(r.index) - 1);
      ids = ids.slice(0, e.pos).concat(newIds, ids.slice(e.pos + e.del));
      chars = chars.slice(0, e.pos).concat(e.ins.split(""), chars.slice(e.pos + e.del));
    }
  }

  const survivors = new Set(ids);
  const checkpoints = new Map<number, Segment[]>();
  for (const [index, snap] of snapshots) {
    const segments: Segment[] = [];
    snap.ids.forEach((id, i) => {
      const hidden = redact.has(originSession[id]!) && !survivors.has(id);
      const last = segments[segments.length - 1];
      if (hidden) {
        if (last && "hidden" in last) last.hidden += 1;
        else segments.push({ hidden: 1 });
      } else if (last && "text" in last) last.text += snap.chars[i];
      else segments.push({ text: snap.chars[i]! });
    });
    checkpoints.set(index, segments);
  }
  return checkpoints;
}
