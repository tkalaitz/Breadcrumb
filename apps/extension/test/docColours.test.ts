import { describe, expect, it } from "vitest";
import { alignLines, docText, lineLetters, untypedPieces } from "../src/docColours";

const text = "My Essay\nThe harbor maps were old. Historical maps are useful primary sources because they capture more.\nThe end.";
const pasteFrom = text.indexOf("because");
const doc = docText(text, [
  { from: pasteFrom, to: pasteFrom + "because they capture more.".length, source: "paste-external" },
  { from: 0, to: 8, source: "block" },
]);
const n = (s: string) => lineLetters(s).norm;

describe("colouring the whole Doc", () => {
  it("keeps only letters and digits, each with its source", () => {
    expect(doc.norm.startsWith("myessaytheharbor")).toBe(true);
    expect(doc.src.length).toBe(doc.norm.length);
    expect(doc.src[0]).toBe(2); // block
    expect(doc.src[doc.norm.indexOf("theharbor")]).toBe(0); // typed
    expect(doc.src[doc.norm.indexOf("because")]).toBe(1); // paste-external
  });

  it("finds painted lines in order, skipping a page number, even when Docs wraps lines differently", () => {
    const painted = ["My Essay", "The harbor maps were old. Historical", "3", "maps are useful primary sources because", "they capture more.", "The end."].map(n);
    const at = alignLines(doc, painted);
    expect(at[0]).toBe(0);
    expect(at[1]).toBe(doc.norm.indexOf("theharbor"));
    expect(at[2]).toBe(-1);
    expect(at[3]).toBe(doc.norm.indexOf("mapsareuseful"));
    expect(at[4]).toBe(doc.norm.indexOf("theycapture"));
    expect(at[5]).toBe(doc.norm.indexOf("theend"));
  });

  it("doesn't place a short line it can't anchor, and does place a long unique one", () => {
    expect(alignLines(doc, [n("maps")])).toEqual([-1]);
    expect(alignLines(doc, [n("primary sources because")])).toEqual([doc.norm.indexOf("primarysources")]);
  });

  it("cuts an aligned line into its untyped pieces", () => {
    const line = "maps are useful primary sources because";
    const { norm } = lineLetters(line);
    const start = doc.norm.indexOf(norm);
    const pieces = untypedPieces(doc, start, norm.length);
    expect(pieces).toEqual([{ a: norm.indexOf("because"), b: norm.length, source: "paste-external" }]);
  });

  it("maps letters back to characters in the painted line", () => {
    const { norm, at } = lineLetters("• Hi, there");
    expect(norm).toBe("hithere");
    expect(at[0]).toBe(2);
    expect(at[2]).toBe(6);
  });
});
