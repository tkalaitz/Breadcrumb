import { randomHex } from "./encoding";
import { textHash } from "./hash";
import { canonicalize } from "./jcs";
import { leafHash } from "./merkle";
import type { EditEvent } from "./schema";
import { applyEvent } from "./text";

/** A pause longer than this starts a new session. */
export const SESSION_GAP_MS = 10 * 60 * 1000;

export class EventLogError extends Error {
  override name = "EventLogError";
}

/** Throws unless sequence numbers strictly increase and timestamps never go backwards. */
export function validateEventLog(events: readonly EditEvent[]): void {
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1]!;
    const cur = events[i]!;
    if (cur.seq <= prev.seq) throw new EventLogError(`Event seq ${cur.seq} does not follow ${prev.seq}`);
    if (cur.t < prev.t) throw new EventLogError(`Event ${cur.seq} is timestamped before event ${prev.seq}`);
  }
}

export function splitSessions(events: readonly EditEvent[], gapMs = SESSION_GAP_MS): EditEvent[][] {
  const sessions: EditEvent[][] = [];
  let current: EditEvent[] = [];
  for (const e of events) {
    const last = current[current.length - 1];
    if (last && e.t - last.t > gapMs) {
      sessions.push(current);
      current = [];
    }
    current.push(e);
  }
  if (current.length) sessions.push(current);
  return sessions;
}

/** The writer's full, unredacted record of one session. Kept privately; revealed sessions copy it into the bundle. */
export interface SessionRecord {
  index: number;
  start: number;
  end: number;
  startHash: string;
  endHash: string;
  salt: string;
  events: EditEvent[];
}

type LeafFields = Pick<SessionRecord, "index" | "start" | "end" | "startHash" | "endHash" | "events">;

export function sessionLeafContent(s: LeafFields): string {
  return canonicalize({
    index: s.index,
    start: s.start,
    end: s.end,
    startHash: s.startHash,
    endHash: s.endHash,
    events: s.events,
  });
}

export function sessionLeafHash(s: LeafFields & { salt: string }): string {
  return leafHash(s.salt, sessionLeafContent(s));
}

export function buildSessionRecords(
  events: readonly EditEvent[],
  options: { gapMs?: number; salts?: readonly string[] } = {},
): { records: SessionRecord[]; finalText: string } {
  validateEventLog(events);
  let text = "";
  const records = splitSessions(events, options.gapMs).map((sessionEvents, index): SessionRecord => {
    const startHash = textHash(text);
    for (const e of sessionEvents) text = applyEvent(text, e);
    return {
      index,
      start: sessionEvents[0]!.t,
      end: sessionEvents[sessionEvents.length - 1]!.t,
      startHash,
      endHash: textHash(text),
      salt: options.salts?.[index] ?? randomHex(32),
      events: sessionEvents,
    };
  });
  return { records, finalText: text };
}
