import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { replay, type EditEvent } from "@breadcrumb/protocol";
import { Replay, viewsFromEvents } from "../src";
import { eventLogArb } from "../../protocol/test/arbitraries";

/** The seq of the event that wrote each character of the draft after the first `n` events. */
function origins(events: readonly EditEvent[], n: number): number[] {
  let cells: number[] = [];
  for (const e of events.slice(0, n)) cells = cells.slice(0, e.pos).concat(Array<number>(e.ins.length).fill(e.seq), cells.slice(e.pos + e.del));
  return cells;
}

describe("replay", () => {
  it("rebuilds the draft at any position, seeking in any order", () => {
    fc.assert(
      fc.property(eventLogArb(undefined, 400), fc.array(fc.nat(), { minLength: 1, maxLength: 12 }), ({ events }, picks) => {
        const r = new Replay(viewsFromEvents(events));
        expect(r.length).toBe(events.length + 1);
        for (const pick of picks) {
          const at = pick % r.length;
          expect(r.textAt(at)).toBe(replay(events.slice(0, at)));
        }
        expect(r.textAt(r.length - 1)).toBe(replay(events));
      }),
      { numRuns: 150 },
    );
  });

  it("marks exactly the surviving text of the latest insertions", () => {
    fc.assert(
      fc.property(eventLogArb(undefined, 120), fc.nat(), fc.integer({ min: 1, max: 30 }), ({ events }, pick, recent) => {
        const r = new Replay(viewsFromEvents(events));
        const at = pick % r.length;
        const cells = origins(events, at);
        const marks = r.recentMarks(at, recent);
        const marked = new Map<number, number>();
        for (const m of marks) {
          const seq = r.steps[at - 1 - m.age]!.event.seq;
          for (let i = m.from; i < m.to; i++) {
            expect(cells[i]).toBe(seq);
            expect(marked.has(i)).toBe(false);
            marked.set(i, seq);
          }
        }
        // Every character from a recent insertion is marked.
        const recentSeqs = new Set(r.steps.slice(Math.max(0, at - recent), at).map((s) => s.event.seq));
        cells.forEach((seq, i) => expect(marked.has(i)).toBe(recentSeqs.has(seq)));
      }),
      { numRuns: 200 },
    );
  });

  it("puts each step on the chart's active-time axis, leaving out long pauses", () => {
    const t = Date.UTC(2026, 10, 18, 22);
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "a", src: "typed" },
      { v: 1, seq: 1, t: t + 30_000, pos: 1, del: 0, ins: "b", src: "typed" },
      { v: 1, seq: 2, t: t + 30_000 + 5 * 60_000, pos: 2, del: 0, ins: "c", src: "typed" },
      { v: 1, seq: 3, t: t + 3 * 3_600_000, pos: 3, del: 0, ins: "d", src: "typed" },
    ];
    const r = new Replay(viewsFromEvents(events));
    expect(r.steps.map((s) => s.x)).toEqual([0, 30_000, 30_000, 30_000]);
    expect(r.steps.map((s) => s.session)).toEqual([0, 0, 0, 1]);
    expect(r.sessionStarts()).toEqual([1, 4]);
    expect(r.positionAtX(0)).toBe(1);
    expect(r.positionAtX(29_999)).toBe(1);
    expect(r.positionAtX(30_000)).toBe(4);
  });

  it("finds the big pastes and blocks, not typing or moves", () => {
    const t = Date.UTC(2026, 10, 18, 22);
    const many = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "Start. ", src: "typed" },
      { v: 1, seq: 1, t: t + 1000, pos: 7, del: 0, ins: many(45), src: "block" },
      { v: 1, seq: 2, t: t + 2000, pos: 0, del: 0, ins: many(39) + " ", src: "paste-external" },
      { v: 1, seq: 3, t: t + 3000, pos: 0, del: 0, ins: many(60) + " ", src: "paste-internal" },
      { v: 1, seq: 4, t: t + 4000, pos: 0, del: 0, ins: many(50) + " ", src: "paste-external" },
    ];
    expect(new Replay(viewsFromEvents(events)).spikes()).toEqual([
      { at: 2, words: 45, src: "block" },
      { at: 5, words: 50, src: "paste-external" },
    ]);
  });
});
