import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { replay, type Annotation, type EditEvent } from "@breadcrumb/protocol";
import { analyze, buildAuthorship, pacing, paragraphNumber, viewsFromEvents } from "../src";
import { eventLogArb } from "../../protocol/test/arbitraries";

describe("authorship map", () => {
  it("always tiles the text exactly: contiguous, non-overlapping, full coverage", () => {
    fc.assert(
      fc.property(eventLogArb(undefined, 120), ({ events, text }) => {
        const { spans, text: rebuilt } = buildAuthorship(viewsFromEvents(events));
        expect(rebuilt).toBe(text);
        let cursor = 0;
        for (const s of spans) {
          expect(s.start).toBe(cursor);
          expect(s.end).toBeGreaterThan(s.start);
          cursor = s.end;
        }
        expect(cursor).toBe(text.length);
      }),
      { numRuns: 200 },
    );
  });

  it("tracks a paste through later edits around it", () => {
    const t = 1_800_000_000_000;
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "Hello world", src: "typed" },
      { v: 1, seq: 1, t: t + 1000, pos: 5, del: 0, ins: " PASTED", src: "paste-external" },
      { v: 1, seq: 2, t: t + 2000, pos: 0, del: 1, ins: "J", src: "typed" },
      { v: 1, seq: 3, t: t + 3000, pos: 8, del: 2, ins: "", src: "delete" },
    ];
    const { spans, text } = buildAuthorship(viewsFromEvents(events));
    expect(text).toBe(replay(events));
    expect(text).toBe("Jello PAED world");
    const paste = spans.filter((s) => s.seq === 1);
    expect(paste.map((s) => text.slice(s.start, s.end)).join("")).toBe(" PAED");
  });
});

describe("conversation prompts", () => {
  const exempt = ["typed", "burst", "dictation", "ime", "autocorrect", "undo", "redo"] as const;

  it("never fire for typing, dictation, IME, autocorrect or text bursts, however large", () => {
    fc.assert(
      fc.property(eventLogArb([...exempt], 80), ({ events }) => {
        const result = analyze(viewsFromEvents(events));
        expect(result.prompts.filter((p) => p.rule !== "single-sitting")).toEqual([]);
        // A single sitting of input-method text (no typing) must not trigger the single-sitting prompt either.
        const nonTyped = events.filter((e) => e.src !== "typed" && e.src !== "undo" && e.src !== "redo");
        if (nonTyped.length === events.length) expect(result.prompts).toEqual([]);
      }),
      { numRuns: 150 },
    );
  });

  const passage = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
  const t = Date.UTC(2026, 10, 18, 22);
  const base: EditEvent[] = [
    { v: 1, seq: 0, t, pos: 0, del: 0, ins: "My intro.\n", src: "typed" },
    { v: 1, seq: 1, t: t + 5000, pos: 10, del: 0, ins: passage, src: "paste-external" },
  ];

  it("ask about a large unannotated external paste, pointing at its paragraph", () => {
    const { prompts } = analyze(viewsFromEvents(base));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.rule).toBe("large-external-paste");
    expect(prompts[0]!.message).toBe("Paragraph 2 includes a pasted passage of 60 words. What is its source?");
    expect(prompts[0]!.anchor).toMatchObject({ type: "text", from: 10, to: 10 + passage.length });
  });

  it("stay quiet once the writer annotates the paste", () => {
    const annotations: Annotation[] = [{ id: "a1", kind: "quotation", citation: "Source", seqs: [1, 1] }];
    const result = analyze(viewsFromEvents(base), { annotations });
    expect(result.prompts).toEqual([]);
    expect(result.ledger[0]!.annotation?.id).toBe("a1");
    expect(result.composition.annotated).toBe(passage.length);
  });

  it("stay quiet when most of the paste was later removed", () => {
    const trimmed = [...base, { v: 1, seq: 2, t: t + 9000, pos: 10, del: passage.length - 20, ins: "", src: "delete" } as EditEvent];
    expect(analyze(viewsFromEvents(trimmed)).prompts).toEqual([]);
  });

  it("note disclosed AI tasks outside the assignment's policy", () => {
    const { prompts } = analyze(viewsFromEvents(base.slice(0, 1)), {
      disclosure: { policyTier: "limited", usedAI: true, tasks: ["brainstorming", "drafting-text"], tools: [{ name: "Claude" }] },
    });
    expect(prompts.map((p) => p.rule)).toEqual(["disclosure-outside-policy"]);
    expect(prompts[0]!.message).toBe(
      "Your AI disclosure includes drafting text. The assignment policy does not list this use as allowed. How did you use AI for it?",
    );
  });
});

describe("pacing", () => {
  it("counts active time, sessions per day, and the calendar span", () => {
    const t = Date.UTC(2026, 10, 16, 15);
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "a", src: "typed" },
      { v: 1, seq: 1, t: t + 60_000, pos: 1, del: 0, ins: "b", src: "typed" },
      { v: 1, seq: 2, t: t + 60_000 + 5 * 60_000, pos: 2, del: 0, ins: "c", src: "typed" }, // 5-min pause: not active
      { v: 1, seq: 3, t: t + 2 * 86_400_000, pos: 3, del: 0, ins: "d", src: "typed" },
    ];
    const p = pacing(viewsFromEvents(events), { timeZone: "UTC" });
    expect(p.sessions.map((s) => s.activeMs)).toEqual([60_000, 0]);
    expect(p.days.map((d) => d.date)).toEqual(["2026-11-16", "2026-11-18"]);
    expect(p.spanDays).toBe(3);
  });
});

describe("paragraphNumber", () => {
  it("counts non-empty lines before the offset", () => {
    const text = "One.\n\nTwo.\nThree.";
    expect(paragraphNumber(text, 0)).toBe(1);
    expect(paragraphNumber(text, text.indexOf("Two"))).toBe(2);
    expect(paragraphNumber(text, text.indexOf("Three") + 2)).toBe(3);
  });
});

describe("imported histories (blocks)", () => {
  const t = Date.UTC(2026, 10, 1, 12);
  const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ") + "\n";
  const blockEvents = (count: number): EditEvent[] => {
    const events: EditEvent[] = [];
    let len = 0;
    for (let i = 0; i < count; i++) {
      const ins = words(60, `b${i}w`);
      events.push({ v: 1, seq: i, t: t + i * 1000, pos: len, del: 0, ins, src: "block" });
      len += ins.length;
    }
    return events;
  };

  it("asks about a few large blocks individually, in neutral words", () => {
    const { prompts, ledger } = analyze(viewsFromEvents(blockEvents(2)));
    expect(ledger.map((e) => e.src)).toEqual(["block", "block"]);
    expect(prompts.map((p) => p.rule)).toEqual(["large-block", "large-block"]);
    expect(prompts[0]!.message).toBe("Paragraph 1 arrived as one block of 60 words. Where did you draft it?");
    expect(prompts.some((p) => /paste/i.test(p.message))).toBe(false);
  });

  it("summarizes many blocks in a single prompt", () => {
    const { prompts } = analyze(viewsFromEvents(blockEvents(6)));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.rule).toBe("large-blocks-summary");
    expect(prompts[0]!.message).toMatch(/^100% of this text arrived in large blocks: 6 passages/);
  });

  it("doesn't list short blocks in the ledger", () => {
    const events: EditEvent[] = [{ v: 1, seq: 0, t, pos: 0, del: 0, ins: "a short run", src: "block" }];
    expect(analyze(viewsFromEvents(events)).ledger).toEqual([]);
  });
});
