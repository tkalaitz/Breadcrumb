import fc from "fast-check";
import { applyEvent, type EditEvent, type Source } from "../src";

export const INSERT_SOURCES: Source[] = [
  "typed",
  "burst",
  "dictation",
  "ime",
  "autocorrect",
  "replace",
  "block",
  "paste-internal",
  "paste-external",
  "undo",
  "redo",
];

export interface Op {
  kind: "insert" | "delete" | "replace";
  posFrac: number;
  lenFrac: number;
  text: string;
  src: Source;
  gap: number;
}

const text = fc.oneof(
  fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 40 }),
  fc.string({ unit: "grapheme", minLength: 1, maxLength: 8 }),
  fc.constant("\n"),
);

/** Mostly short pauses, with occasional long ones that start new sessions. */
const gap = fc.oneof(
  { arbitrary: fc.integer({ min: 0, max: 120_000 }), weight: 8 },
  { arbitrary: fc.integer({ min: 600_001, max: 3 * 86_400_000 }), weight: 1 },
);

export const opArb = (sources: Source[] = INSERT_SOURCES): fc.Arbitrary<Op> =>
  fc.record({
    kind: fc.constantFrom("insert", "insert", "delete", "replace"),
    posFrac: fc.double({ min: 0, max: 1, noNaN: true }),
    lenFrac: fc.double({ min: 0, max: 1, noNaN: true }),
    text,
    src: fc.constantFrom(...sources),
    gap,
  });

/** Turns abstract operations into a valid event log (every edit is in bounds for the text at that point). */
export function buildEvents(ops: readonly Op[], start = Date.UTC(2026, 10, 16, 18)): { events: EditEvent[]; text: string } {
  let doc = "";
  let t = start;
  const events: EditEvent[] = [];
  ops.forEach((op, seq) => {
    t += op.gap;
    const pos = Math.min(doc.length, Math.floor(op.posFrac * (doc.length + 1)));
    const room = doc.length - pos;
    const kind = room === 0 ? "insert" : op.kind;
    const del = kind === "insert" ? 0 : 1 + Math.floor(op.lenFrac * (room - 1));
    const ins = kind === "delete" ? "" : op.text;
    const e: EditEvent = { v: 1, seq, t, pos, del, ins, src: ins ? op.src : "delete" };
    events.push(e);
    doc = applyEvent(doc, e);
  });
  return { events, text: doc };
}

export const eventLogArb = (sources?: Source[], maxOps = 60) =>
  fc.array(opArb(sources), { minLength: 1, maxLength: maxOps, size: "max" }).map((ops) => buildEvents(ops));
