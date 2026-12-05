import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { replay, type Annotation, type EditEvent } from "@breadcrumb/protocol";
import { analyze, applyEventToSpans, buildAuthorship, composition, isGone, pacing, paragraphNumber, passageOf, placeOf, promptChecks, timeOn, viewsFromEvents } from "../src";
import { eventLogArb } from "../../protocol/test/arbitraries";

describe("authorship map", () => {
  it("edits spans in place exactly as the reference functions rebuild them (no moves)", () => {
    // buildAuthorship keeps its spans in a list edited in place, for speed on long histories. Without moves, the
    // result must equal folding the plain reference functions over the history.
    fc.assert(
      fc.property(eventLogArb(undefined, 200), ({ events }) => {
        const plain = events.map((e) => (e.src === "paste-internal" ? { ...e, src: "typed" as const } : e));
        const views = viewsFromEvents(plain);
        let expected: ReturnType<typeof buildAuthorship>["spans"] = [];
        for (const v of views) for (const e of v.events) expected = applyEventToSpans(expected, e, v.index);
        expect(buildAuthorship(views).spans).toEqual(expected);
      }),
    );
  });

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
    expect(prompts[0]!.message).toBe("Paragraph 2 contains 60 words that were pasted in. Where are they from?");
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
    expect(prompts[0]!.message).toBe("Paragraph 1 appeared all at once (60 words) instead of being typed here. Where did you write it?");
    expect(prompts.some((p) => /paste/i.test(p.message))).toBe(false);
  });

  it("names a block that is almost the whole text as the text, not a paragraph", () => {
    const ins = words(200, "big") + words(200, "more") + "a short typed note\n";
    const events: EditEvent[] = [{ v: 1, seq: 0, t, pos: 0, del: 0, ins, src: "block" }];
    const { prompts } = analyze(viewsFromEvents(events));
    expect(prompts[0]!.message).toBe("All of the text appeared all at once (404 words) instead of being typed here. Where did you write it?");
  });

  it("summarizes many blocks in a single prompt", () => {
    const { prompts } = analyze(viewsFromEvents(blockEvents(6)));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.rule).toBe("large-blocks-summary");
    expect(prompts[0]!.message).toMatch(/^100% of this text appeared all at once instead of being typed here, in 6 chunks/);
    // Each passage is listed, top to bottom, so the question can point at every one of them.
    const passages = prompts[0]!.passages!;
    expect(passages).toHaveLength(6);
    expect(passages.every((p, i) => p.words === 60 && (i === 0 || p.from > passages[i - 1]!.from))).toBe(true);
  });

  it("doesn't list short blocks in the ledger", () => {
    const events: EditEvent[] = [{ v: 1, seq: 0, t, pos: 0, del: 0, ins: "a short run", src: "block" }];
    expect(analyze(viewsFromEvents(events)).ledger).toEqual([]);
  });
});

describe("moved text", () => {
  const t = Date.UTC(2026, 10, 1, 12);
  const BLOCK = Array.from({ length: 30 }, (_, i) => `moved${i}`).join(" ") + "\n";
  const INTRO = "Intro line.\n";
  const ev = (seq: number, pos: number, del: number, ins: string, src: EditEvent["src"]): EditEvent => ({ v: 1, seq, t: t + seq * 1000, pos, del, ins, src });
  // A block arrives, the writer types an intro above it, then cuts the block and pastes it above the intro.
  const cutAndPaste: EditEvent[] = [
    ev(0, 0, 0, BLOCK, "block"),
    ev(1, 0, 0, INTRO, "typed"),
    ev(2, INTRO.length, BLOCK.length, "", "delete"),
    ev(3, 0, 0, BLOCK, "paste-internal"),
  ];

  it("keeps the origin of a block that was cut and pasted", () => {
    const result = analyze(viewsFromEvents(cutAndPaste));
    expect(result.text).toBe(BLOCK + INTRO);
    expect(result.spans[0]).toMatchObject({ start: 0, end: BLOCK.length, src: "block", seq: 0, moved: 3 });
    expect(composition(result.spans).bySource).toEqual({ block: BLOCK.length, typed: INTRO.length });
    // Both rows point at the block where it is now: the block's own row, and the move.
    expect(result.ledger.map((e) => [e.src, e.surviving])).toEqual([
      ["block", BLOCK.length],
      ["paste-internal", BLOCK.length],
    ]);
    expect(passageOf(result.spans, 0)).toEqual({ from: 0, to: BLOCK.length });
    expect(passageOf(result.spans, 3)).toEqual({ from: 0, to: BLOCK.length });
  });

  it("counts what is left after the moved text is edited", () => {
    const cut = BLOCK.indexOf("moved10");
    const events = [...cutAndPaste, ev(4, cut, "moved10 ".length, "", "delete")];
    const result = analyze(viewsFromEvents(events));
    expect(result.ledger[0]!.surviving).toBe(BLOCK.length - "moved10 ".length);
    expect(passageOf(result.spans, 0)).toEqual({ from: 0, to: BLOCK.length - "moved10 ".length });
  });

  it("keeps the origin of a copy, and never counts more than 100% kept", () => {
    const events = [ev(0, 0, 0, BLOCK, "block"), ev(1, BLOCK.length, 0, BLOCK, "paste-internal")];
    const result = analyze(viewsFromEvents(events));
    expect(composition(result.spans).bySource).toEqual({ block: 2 * BLOCK.length });
    expect(result.ledger[0]!.surviving).toBe(BLOCK.length);
  });

  it("treats a move it can't trace as its own source", () => {
    const events = [ev(0, 0, 0, BLOCK, "paste-internal")];
    const { spans } = buildAuthorship(viewsFromEvents(events));
    expect(spans).toEqual([{ start: 0, end: BLOCK.length, src: "paste-internal", session: 0, seq: 0 }]);
  });

  it("points at the biggest piece when a passage is split far apart", () => {
    const filler = "x".repeat(300) + "\n";
    const half = BLOCK.indexOf("moved20");
    // Most of the block is cut and pasted after 300 characters of new text; the rest stays at the top.
    const events = [
      ev(0, 0, 0, BLOCK, "block"),
      ev(1, BLOCK.length, 0, filler, "typed"),
      ev(2, 0, half, "", "delete"),
      ev(3, BLOCK.length - half + filler.length, 0, BLOCK.slice(0, half), "paste-internal"),
    ];
    const result = analyze(viewsFromEvents(events));
    const at = passageOf(result.spans, 0)!;
    expect(result.text.slice(at.from, at.to)).toBe(BLOCK.slice(0, half));
  });
});

describe("pastes that are gone", () => {
  const t = Date.UTC(2026, 10, 1, 12);
  const later = t + 2 * 3_600_000; // a new session
  const BLOCK = Array.from({ length: 30 }, (_, i) => `pasted${i}`).join(" ") + "\n";
  const OWN = "My own version of this paragraph, written again.\n";
  const INTRO = "An introduction I typed.\n";
  const OUTRO = "A conclusion I typed.\n";
  const ev = (seq: number, at: number, pos: number, del: number, ins: string, src: EditEvent["src"]): EditEvent => ({ v: 1, seq, t: at, pos, del, ins, src });

  it("says when a rewritten paste was removed, and what was written in its place", () => {
    const events = [ev(0, t, 0, 0, BLOCK, "block"), ev(1, later, 0, BLOCK.length, "", "delete"), ev(2, later + 1000, 0, 0, OWN, "typed")];
    const { ledger, text } = analyze(viewsFromEvents(events));
    const entry = ledger[0]!;
    expect(isGone(entry)).toBe(true);
    expect(entry.keptWords).toBe(0);
    expect(entry.cut).toEqual({ first: later, last: later, sessions: 1 });
    expect(text.slice(entry.place!.from, entry.place!.to)).toBe(OWN.trimEnd());
    expect(entry.place!.at).toBe(0);
  });

  it("doesn't show an older neighbouring paragraph as the replacement", () => {
    const events = [
      ev(0, t, 0, 0, INTRO, "typed"),
      ev(1, t + 1000, INTRO.length, 0, BLOCK, "block"),
      ev(2, t + 2000, INTRO.length + BLOCK.length, 0, OUTRO, "typed"),
      ev(3, later, INTRO.length, BLOCK.length, "", "delete"),
    ];
    const entry = analyze(viewsFromEvents(events)).ledger[0]!;
    expect(isGone(entry)).toBe(true);
    expect(entry.cut?.sessions).toBe(1);
    expect(entry.place).toBeUndefined();
  });

  it("counts a paste with only a word or two left as gone", () => {
    const keep = "pasted0 pasted1 ";
    const events = [ev(0, t, 0, 0, BLOCK, "block"), ev(1, later, keep.length, BLOCK.length - keep.length - 1, "", "delete")];
    const entry = analyze(viewsFromEvents(events)).ledger[0]!;
    expect(entry.surviving).toBeGreaterThan(0);
    expect(entry.keptWords).toBe(2);
    expect(isGone(entry)).toBe(true);
  });

  it("keeps a paste that is still there out of the gone group", () => {
    const entry = analyze(viewsFromEvents([ev(0, t, 0, 0, BLOCK, "block")])).ledger[0]!;
    expect(entry.keptWords).toBe(30);
    expect(isGone(entry)).toBe(false);
    expect(entry.cut).toBeUndefined();
  });
});

describe("placeOf", () => {
  const text = "Title\none two three\nfour five six\nseven eight nine ten eleven twelve thirteen fourteen fifteen sixteen\n";
  it("names one paragraph, a run of paragraphs, or the whole text", () => {
    expect(placeOf(text, text.indexOf("four"), text.indexOf("six") + 3)).toBe("Paragraph 3");
    expect(placeOf(text, text.indexOf("one"), text.indexOf("six") + 3)).toBe("Paragraphs 2–3");
    expect(placeOf(text, 0, text.length)).toBe("All of the text");
    expect(placeOf(text, text.indexOf("one"), text.length)).toBe("Almost all of the text");
  });
});

describe("promptChecks", () => {
  it("names each check with the thresholds the rules use", () => {
    expect(promptChecks()).toEqual([
      "40 or more words that appeared all at once, such as a paste",
      "80% or more of the text written in one sitting, with almost no revising",
    ]);
  });
  it("adds the disclosure check only when there is a disclosure", () => {
    expect(promptChecks(true)).toHaveLength(3);
    expect(promptChecks(true)[2]).toMatch(/disclosure/);
  });
});

describe("time spent", () => {
  const t = Date.UTC(2026, 10, 18, 22);
  const sum = (a: Float64Array) => a.reduce((n, x) => n + x, 0);

  it("always adds up to the writing time, with one entry per character", () => {
    fc.assert(
      fc.property(eventLogArb(undefined, 120), ({ events, text }) => {
        const a = analyze(viewsFromEvents(events));
        expect(a.timeSpent.perChar.length).toBe(text.length);
        expect(sum(a.timeSpent.perChar) + a.timeSpent.onDeletedMs).toBeCloseTo(a.pacing.totalActiveMs, 3);
      }),
      { numRuns: 150 },
    );
  });

  it("credits each part with the time spent writing it, and deleted text separately", () => {
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "Intro.\n", src: "typed" },
      { v: 1, seq: 1, t: t + 30_000, pos: 7, del: 0, ins: "Body that I will delete.", src: "typed" },
      { v: 1, seq: 2, t: t + 90_000, pos: 7, del: 24, ins: "", src: "delete" },
      { v: 1, seq: 3, t: t + 100_000, pos: 7, del: 0, ins: "Body.", src: "typed" },
      // A break of more than 2 minutes doesn't count.
      { v: 1, seq: 4, t: t + 400_000, pos: 0, del: 0, ins: "My ", src: "typed" },
    ];
    const a = analyze(viewsFromEvents(events));
    expect(a.text).toBe("My Intro.\nBody.");
    expect(timeOn(a.timeSpent, 0, 10)).toBe(60_000); // the deletion counts as work on the intro, just before it
    expect(timeOn(a.timeSpent, 10, 15)).toBe(10_000);
    expect(a.timeSpent.onDeletedMs).toBe(30_000);
  });

  it("keeps the time of text that was cut and pasted elsewhere", () => {
    const moved = "A paragraph written slowly.";
    const events: EditEvent[] = [
      { v: 1, seq: 0, t, pos: 0, del: 0, ins: "Start.\n", src: "typed" },
      { v: 1, seq: 1, t: t + 60_000, pos: 7, del: 0, ins: moved, src: "typed" },
      { v: 1, seq: 2, t: t + 61_000, pos: 7, del: moved.length, ins: "", src: "delete" },
      { v: 1, seq: 3, t: t + 62_000, pos: 0, del: 0, ins: moved + "\n", src: "paste-internal" },
    ];
    const a = analyze(viewsFromEvents(events));
    expect(a.text).toBe(`${moved}\nStart.\n`);
    expect(a.timeSpent.onDeletedMs).toBe(0);
    expect(timeOn(a.timeSpent, 0, moved.length)).toBeGreaterThanOrEqual(60_000);
  });
});
