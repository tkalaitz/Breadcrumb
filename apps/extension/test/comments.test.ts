import { describe, expect, it } from "vitest";
import type { Annotation } from "@breadcrumb/protocol";
import { decodeComment, encodeComment, onePerTarget, type SharedComment } from "../src/comments/format";

const about = { title: "Pasted from elsewhere, 3 Dec 2026, 14:02", detail: "“The harbour was dredged in 1851.”" };

describe("Breadcrumb comments in Google Docs", () => {
  it("reads back what it wrote", () => {
    const a: Annotation = { id: "x", kind: "quotation", seqs: [120, 120], citation: "Smith 2020, p. 4", note: "From the article\nwe read in class." };
    const text = encodeComment("t.0", a, about);
    expect(text).toBe(
      "Quotation · Source: Smith 2020, p. 4\nFrom the article\nwe read in class.\n\nBreadcrumb comment on: Pasted from elsewhere, 3 Dec 2026, 14:02 – “The harbour was dredged in 1851.”\n[breadcrumb t.0 120-120 quotation]",
    );
    expect(decodeComment(text)).toEqual({
      tab: "t.0",
      seqs: [120, 120],
      kind: "quotation",
      citation: "Smith 2020, p. 4",
      note: "From the article\nwe read in class.",
      about: "Pasted from elsewhere, 3 Dec 2026, 14:02 – “The harbour was dredged in 1851.”",
    });
  });

  it("reads a comment with no note or source", () => {
    const text = encodeComment("t.notes", { id: "y", kind: "assistive-tool", seqs: [3, 90] }, { title: "Session 2", detail: "" });
    expect(decodeComment(text)).toEqual({ tab: "t.notes", seqs: [3, 90], kind: "assistive-tool", about: "Session 2" });
  });

  it("keeps the text of a comment edited in Google Docs as its note", () => {
    const text = "I typed this from my notebook.\n\nBreadcrumb comment on: Session 1\n[breadcrumb t.0 0-10 my-own-notes]";
    expect(decodeComment(text)).toMatchObject({ kind: "my-own-notes", note: "I typed this from my notebook.", about: "Session 1" });
  });

  it("ignores comments that Breadcrumb didn't write", () => {
    expect(decodeComment("Can you cite this?")).toBeNull();
    expect(decodeComment("Odd\n[breadcrumb t.0 9-3 quotation]")).toBeNull();
    expect(decodeComment("Odd\n[breadcrumb t.0 1-3 essay]")).toBeNull();
  });

  it("shortens a long passage in the comment", () => {
    const text = encodeComment("t.0", { id: "z", kind: "other", seqs: [1, 1], note: "n" }, { title: "Pasted", detail: "a ".repeat(200) });
    const line = text.split("\n").find((l) => l.startsWith("Breadcrumb comment on: "))!;
    expect(line.length).toBeLessThanOrEqual("Breadcrumb comment on: ".length + 140);
    expect(line.endsWith("…")).toBe(true);
  });

  it("shows one comment per paste or session: your own, then the earliest", () => {
    const c = (id: string, mine: boolean, createdAt: number, seqs: [number, number] = [5, 5]): SharedComment => ({
      commentId: id,
      tab: "t.0",
      annotation: { id: `gdoc:${id}`, kind: "other", seqs },
      about: "",
      author: id,
      mine,
      createdAt,
      resolved: false,
      replies: [],
    });
    const shown = onePerTarget([c("a", false, 1), c("b", true, 3), c("c", true, 2), c("d", false, 9, [6, 8])]);
    expect(shown.map((s) => s.commentId).sort()).toEqual(["c", "d"]);
  });
});
