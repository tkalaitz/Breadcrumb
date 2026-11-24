import { beforeAll, describe, expect, it } from "vitest";
import { analyzeBundle, type Analysis, type Span } from "@breadcrumb/analytics";
import { buildSamples } from "@breadcrumb/samples";
import { formatDuration } from "../src/format";
import { describeProcess, passageLine, passageMap, passageTrait, type Formatters } from "../src/summary";

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const fmt: Formatters = { day, range: (a, b) => `${day(a)}–${day(b)}`, duration: formatDuration };

let samples: Record<string, Analysis> = {};
beforeAll(async () => {
  const built = await buildSamples();
  samples = Object.fromEntries(built.samples.map(({ script, bundle }) => [script.id, analyzeBundle(bundle)]));
});

/** A hand-made analysis: typed text, one session, for the shapes the samples don't cover. */
function typed(text: string, start = Date.UTC(2026, 10, 18, 15)): Analysis {
  const spans: Span[] = [{ start: 0, end: text.length, src: "typed", session: 0 }];
  return {
    text,
    spans,
    prompts: [],
    ledger: [],
    rhythm: { deletionRatio: 0.05 },
    pacing: { sessions: [{ index: 0, start, end: start + 600_000, elided: false, activeMs: 540_000, added: text.length, deleted: 0 }], days: [], totalActiveMs: 540_000, spanDays: 1 },
  } as unknown as Analysis;
}

describe("the summary", () => {
  it("tells a typed, revised draft as typed, with its revision", () => {
    const s = describeProcess(samples["iterative-reviser"]!, fmt);
    expect(s[0]).toMatch(/^193 words, written over 7 days \(.+\) in 4 sessions, with 12 min of active writing\.$/);
    expect(s).toContain("Nearly all of the text was typed in this Doc.");
    expect(s).toContain("Revision was moderate: 27 characters deleted for every 100 added.");
    expect(s[s.length - 1]).toBe("No questions to review.");
  });

  it("names the pastes, the day they arrived, and the open question", () => {
    const s = describeProcess(samples["external-paste"]!, fmt);
    expect(s).toContain("56% of the text was pasted from elsewhere on 2026-11-19, in 2 passages.");
    expect(s).toContain("Those passages are almost unchanged since.");
    expect(s[s.length - 1]).toBe("One question to review about paragraph 2.");
  });

  it("accounts for the rest of the text when little was typed, as shares of the whole", () => {
    const s = describeProcess(samples["dictation-user"]!, fmt);
    expect(s).toContain("31% of the text was typed in this Doc.");
    expect(s).toContain("51% has a comment from the writer and 18% was entered all at once.");
  });

  it("says one session plainly", () => {
    expect(describeProcess(typed("A short note, typed at once."), fmt)[0]).toBe("6 words, written in one session on 2026-11-18, with 9 min of active writing.");
  });
});

describe("paragraph by paragraph", () => {
  it("lists paragraphs with their story", () => {
    const map = passageMap(samples["external-paste"]!);
    expect(map.kind).toBe("paragraphs");
    expect(map.passages.map((p) => p.number)).toEqual([1, 2, 3, 4]);
    expect(passageTrait(map.passages[0]!)).toMatchObject({ label: "Typed", group: "typed", share: 1 });
    expect(passageLine(map.passages[0]!, fmt)).toBe("1 session, 2026-11-15");
    expect(passageTrait(map.passages[1]!)).toMatchObject({ label: "Pasted", group: "paste-external" });
    expect(passageLine(map.passages[1]!, fmt)).toBe("149 words at once · 2026-11-19 · 1 question");
  });

  it("gives a block the same word count as the question about it", () => {
    const a = samples["external-paste"]!;
    const question = a.prompts.find((p) => p.rule === "large-external-paste")!;
    const words = Number(/(\d+) words/.exec(question.message)![1]);
    expect(passageMap(a).passages[1]!.block!.words).toBe(words);
  });

  it("tags a mixed passage with its main source and share, and names the next source in the line", () => {
    const p = passageMap(samples["dictation-user"]!).passages[2]!;
    const trait = passageTrait(p)!;
    expect(trait.label).toBe("All at once");
    expect(trait.share).toBeLessThan(0.95);
    expect(passageLine(p, fmt)).toBe("20% typed · 1 session, 2026-11-18");
  });

  it("groups paragraphs into sections when the text has headings", () => {
    const text = "A Title for the Essay\nAn opening paragraph that ends here.\nThe First Part\nBody text, with a full stop.\nMore body text.\nThe Second Part\nThe end.";
    const map = passageMap(typed(text));
    expect(map.kind).toBe("sections");
    expect(map.passages.map((p) => p.title)).toEqual(["A Title for the Essay", "The First Part", "The Second Part"]);
    // Each section runs from its heading to the line before the next heading.
    expect(text.slice(map.passages[1]!.from, map.passages[1]!.to)).toBe("The First Part\nBody text, with a full stop.\nMore body text.");
  });

  it("keeps plain paragraphs when there is at most one heading", () => {
    const map = passageMap(typed("Just a Title\nOne paragraph.\nAnother paragraph."));
    expect(map.kind).toBe("paragraphs");
    expect(map.passages).toHaveLength(3);
  });
});
