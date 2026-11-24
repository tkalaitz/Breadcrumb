import { z } from "zod";
import { textHash } from "./hash";
import { canonicalize } from "./jcs";
import { merkleRoot } from "./merkle";
import { BundleSchema, isElided, type Bundle, type RevealedSession } from "./schema";
import { sessionLeafHash, validateEventLog } from "./sessions";
import { keyFingerprint, verifyMessage } from "./signing";
import { applyEventToCells, countChanges, knownText, segmentsLength, segmentsToCells, type Cells } from "./text";

export type CheckStatus = "pass" | "fail" | "not-applicable";
export type CheckId = "format" | "signature" | "structure" | "timeline" | "replay" | "final-text" | "anchoring";

export interface Check {
  id: CheckId;
  label: string;
  status: CheckStatus;
  detail: string;
}

/**
 * How a session boundary was checked against its committed hash:
 * `verified`: replayed text matches. `mismatch`: it does not.
 * `hidden`: the document contained private text at that point, so the hash could not be recomputed.
 * `private`: the whole session is private.
 */
export type BoundaryStatus = "verified" | "mismatch" | "hidden" | "private";

export interface SessionVerification {
  index: number;
  elided: boolean;
  start: BoundaryStatus;
  end: BoundaryStatus;
}

export interface VerificationReport {
  ok: boolean;
  checks: Check[];
  sessions: SessionVerification[];
  /** The parsed bundle, when it matched the schema. */
  bundle?: Bundle;
}

const LABELS: Record<CheckId, string> = {
  format: "Bundle format",
  signature: "Signature",
  structure: "Session records",
  timeline: "Tamper-evident timeline",
  replay: "Edit history replays",
  "final-text": "Submitted text matches history",
  anchoring: "Independent timestamp",
};

function check(id: CheckId, status: CheckStatus, detail: string): Check {
  return { id, label: LABELS[id], status, detail };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export async function verifyBundle(input: unknown): Promise<VerificationReport> {
  const parsed = BundleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      checks: [check("format", "fail", `This file is not a valid Breadcrumb bundle.\n${z.prettifyError(parsed.error)}`)],
      sessions: [],
    };
  }
  const bundle = parsed.data;
  const { payload } = bundle;
  const checks: Check[] = [check("format", "pass", "This is a Breadcrumb bundle, version 1.")];

  const signatureOk = await verifyMessage(payload.signer.publicKeyJwk, canonicalize(payload), bundle.signature);
  checks.push(
    signatureOk
      ? check(
          "signature",
          "pass",
          `Signed by ${payload.signer.displayName || "an unnamed writer"} with key ${keyFingerprint(payload.signer.publicKeyJwk)}. ` +
            "The key shows which browser signed it, not who the writer is.",
        )
      : check("signature", "fail", "The signature doesn't match. The bundle was changed after sealing, or signed with a different key."),
  );

  const structureIssues = checkStructure(bundle);
  checks.push(
    structureIssues.length === 0
      ? check("structure", "pass", `${plural(bundle.sessions.length, "session")} match the signed summary.`)
      : check("structure", "fail", structureIssues.join("\n")),
  );

  let computedRoot: string | null = null;
  try {
    computedRoot = merkleRoot(bundle.sessions.map((s) => (isElided(s) ? s.leafHash : sessionLeafHash(s))));
  } catch {
    computedRoot = null;
  }
  const elidedCount = bundle.sessions.filter(isElided).length;
  checks.push(
    computedRoot === payload.merkleRoot
      ? check(
          "timeline",
          "pass",
          elidedCount
            ? `Every session, including ${plural(elidedCount, "private session")}, is committed to the signed timeline.`
            : "Every session is committed to the signed timeline.",
        )
      : check("timeline", "fail", "The sessions don't add up to the signed timeline. Something was added, removed, reordered or edited."),
  );

  const replay = replayBundle(bundle);
  const mismatches = replay.sessions.filter((s) => s.start === "mismatch" || s.end === "mismatch");
  const hiddenBoundaries = replay.sessions.filter((s) => !s.elided && (s.start === "hidden" || s.end === "hidden")).length;
  if (replay.error) {
    checks.push(check("replay", "fail", replay.error));
  } else if (mismatches.length) {
    checks.push(
      check("replay", "fail", `Replaying the edits doesn't reproduce the recorded text in session ${mismatches.map((s) => s.index + 1).join(", ")}.`),
    );
  } else {
    const revealed = bundle.sessions.length - elidedCount;
    let detail = `Replayed ${plural(revealed, "session")} and matched the recorded text at each checked boundary.`;
    if (hiddenBoundaries) {
      detail += ` ${plural(hiddenBoundaries, "session")} began or ended with private text in the document, so those boundaries were checked at the next point where all text was visible.`;
    }
    checks.push(check("replay", "pass", detail));
  }

  const finalFromHistory = replay.cells ? knownText(replay.cells) : null;
  const lastSession = bundle.sessions[bundle.sessions.length - 1]!;
  const finalOk =
    finalFromHistory === bundle.finalText &&
    textHash(bundle.finalText) === payload.finalTextHash &&
    !isElided(lastSession) &&
    lastSession.endHash === payload.finalTextHash;
  checks.push(
    finalOk
      ? check("final-text", "pass", "The submitted text is exactly what the edit history produces.")
      : check("final-text", "fail", "The submitted text doesn't match the end of the edit history."),
  );

  checks.push(
    check("anchoring", "not-applicable", "Not configured. Times come from the writer's device clock and aren't independently confirmed."),
  );

  return {
    ok: checks.every((c) => c.status !== "fail"),
    checks,
    sessions: replay.sessions,
    bundle,
  };
}

function checkStructure(bundle: Bundle): string[] {
  const issues: string[] = [];
  const { sessions } = bundle;
  const summaries = bundle.payload.sessionSummaries;
  if (sessions.length !== summaries.length) {
    issues.push(`The bundle has ${sessions.length} sessions but the signed summary lists ${summaries.length}.`);
    return issues;
  }

  let expectedLength = 0;
  const revealedEvents = [];
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i]!;
    const sum = summaries[i]!;
    const n = i + 1;
    if (s.index !== i || sum.index !== i) issues.push(`Session ${n} is out of order.`);
    if (isElided(s) !== sum.elided) issues.push(`Session ${n}'s private flag doesn't match the signed summary.`);
    if (s.start !== sum.start || s.end !== sum.end) issues.push(`Session ${n}'s times don't match the signed summary.`);
    if (sum.start > sum.end) issues.push(`Session ${n} ends before it starts.`);
    if (i > 0 && summaries[i - 1]!.end > sum.start) issues.push(`Session ${n} starts before session ${i} ends.`);

    if (!isElided(s)) {
      const first = s.events[0]!;
      const last = s.events[s.events.length - 1]!;
      if (first.t !== s.start || last.t !== s.end) issues.push(`Session ${n}'s times don't match its edits.`);
      const { added, deleted } = countChanges(s.events);
      if (added !== sum.added || deleted !== sum.deleted) issues.push(`Session ${n}'s edit counts don't match the signed summary.`);
      revealedEvents.push(...s.events);

      const previousElided = i > 0 && isElided(sessions[i - 1]!);
      if (previousElided && !s.checkpoint) issues.push(`Session ${n} follows a private session but has no starting checkpoint.`);
      if (!previousElided && s.checkpoint) issues.push(`Session ${n} has an unexpected checkpoint.`);
      if (s.checkpoint && segmentsLength(s.checkpoint) !== expectedLength) {
        issues.push(`Session ${n}'s checkpoint length doesn't match the signed edit counts.`);
      }
    }
    expectedLength += sum.added - sum.deleted;
  }

  if (expectedLength !== bundle.finalText.length) issues.push("The signed edit counts don't add up to the submitted text's length.");
  if (isElided(sessions[sessions.length - 1]!)) issues.push("The last session is private, so the submitted text can't be linked to the history.");
  try {
    validateEventLog(revealedEvents);
  } catch (err) {
    issues.push((err as Error).message);
  }
  for (const a of bundle.payload.annotations) {
    if (a.seqs[0] > a.seqs[1]) issues.push(`Annotation ${a.id} has an inverted range.`);
  }
  return issues;
}

function boundary(cells: Cells, expectedHash: string): BoundaryStatus {
  const text = knownText(cells);
  if (text === null) return "hidden";
  return textHash(text) === expectedHash ? "verified" : "mismatch";
}

function replayBundle(bundle: Bundle): { sessions: SessionVerification[]; cells: Cells | null; error?: string } {
  const result: SessionVerification[] = [];
  let cells: Cells = [];
  for (const s of bundle.sessions) {
    if (isElided(s)) {
      result.push({ index: s.index, elided: true, start: "private", end: "private" });
      continue;
    }
    if (s.checkpoint) cells = segmentsToCells(s.checkpoint);
    const start = boundary(cells, s.startHash);
    try {
      for (const e of (s as RevealedSession).events) cells = applyEventToCells(cells, e);
    } catch {
      return {
        sessions: result,
        cells: null,
        error: `An edit in session ${s.index + 1} falls outside the document, so the history can't be replayed.`,
      };
    }
    result.push({ index: s.index, elided: false, start, end: boundary(cells, s.endHash) });
  }
  return { sessions: result, cells };
}
