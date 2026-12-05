import { describe, expect, it } from "vitest";
import { matchPassage, type Segment } from "../src/passageMatch";

/** Letters and digits only, lower-cased, as the page and the panel compare text. */
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The passage letters the segments cover, in order. */
const covered = (want: string, segs: Segment[]) => segs.map((g) => want.slice(g.wi, g.wj)).join("");

const P1 = "The archive holds four charts of the harbour, drawn between 1790 and 1880.";
const P2 = "Each was made for a different reader: a navy captain, a customs officer and a railway company.";
const P3 = "Read side by side, they show less about the harbour than about what each reader needed to see.";

describe("finding a passage among the painted letters", () => {
  it("matches a passage drawn without interruption in one piece", () => {
    const drawn = norm(`Intro text here. ${P1} ${P2} Afterwards.`);
    const want = norm(`${P1} ${P2}`);
    const segs = matchPassage(drawn, want)!;
    expect(segs).toHaveLength(1);
    expect(covered(want, segs)).toBe(want);
  });

  it("picks the passage up again after a page break's footer and header", () => {
    const drawn = norm(`${P1} ${P2.slice(0, 40)} Page 12 of 104  Running head: Maps and Memory ${P2.slice(40)} ${P3}`);
    const want = norm(`${P1} ${P2} ${P3}`);
    const segs = matchPassage(drawn, want)!;
    expect(segs.length).toBeGreaterThan(1);
    expect(covered(want, segs)).toBe(want);
    // The footer isn't part of any piece.
    for (const g of segs) expect(drawn.slice(g.a, g.b)).toBe(want.slice(g.wi, g.wj));
  });

  it("goes past list numbers that the page draws but the text doesn't hold", () => {
    const drawn = norm(`1. ${P1}\n2. ${P2}\n3. ${P3}`);
    const want = norm(`${P1}\n${P2}\n${P3}`);
    expect(covered(want, matchPassage(drawn, want)!)).toBe(want);
  });

  it("extends back to the start when the first match is in the middle", () => {
    // The start of the passage is cut off by a header: the first snippet that matches is further in.
    const drawn = norm(`${P1.slice(0, 30)} HEADER 7 ${P1.slice(30)} ${P2}`);
    const want = norm(`${P1} ${P2}`);
    expect(covered(want, matchPassage(drawn, want)!)).toBe(want);
  });

  it("doesn't jump to the same words far away", () => {
    // The rest of the passage is off screen; the same opening words appear much later, in another paragraph.
    const filler = "Unrelated words fill this stretch of the page. ".repeat(20);
    const drawn = norm(`${P1} ${filler} ${P2.slice(0, 20)}`);
    const want = norm(`${P1} ${P2}`);
    const segs = matchPassage(drawn, want)!;
    expect(covered(want, segs)).toBe(norm(P1));
  });

  it("finds nothing when the passage isn't drawn", () => {
    expect(matchPassage(norm(P3), norm(P1))).toBeNull();
  });
});
