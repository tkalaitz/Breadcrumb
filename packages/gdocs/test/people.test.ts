import { describe, expect, it } from "vitest";
import { applyChangelog, contributions, createImportState, MAIN_TAB, parseSignedInUser, type ChangelogEntry } from "../src";

const T0 = Date.UTC(2026, 10, 1);
const log = (...edits: [string, string][]): ChangelogEntry[] => {
  let len = 0;
  return edits.map(([user, text], i) => {
    const entry: ChangelogEntry = [{ ty: "is", ibi: len + 1, s: text }, T0 + i * 1000, user, i + 1, "s", i];
    len += text.length;
    return entry;
  });
};

describe("parseSignedInUser", () => {
  it("reads the account ID from the page's startup data", () => {
    const script = "config = {'email': 'x@example.edu', 'l': 'en', 'ogi': '01234567890123456789', 'oui': '98765432109876543210', 'fogi': '1'};";
    expect(parseSignedInUser(script)).toBe("01234567890123456789");
  });
  it("returns null when the page doesn't contain it", () => {
    expect(parseSignedInUser("<html>nothing here</html>")).toBeNull();
  });
});

describe("contributions", () => {
  const state = applyChangelog(
    createImportState(),
    log(["student", "A long paragraph the student wrote themselves. "], ["student", "And another one. "], ["teacher", "Typo."]),
  );
  const tab = state.tabs[MAIN_TAB]!;

  it("measures each account's share of inserted text, largest first", () => {
    const parts = contributions(state, tab);
    expect(parts.map((p) => p.author)).toEqual(["student", "teacher"]);
    expect(parts[0]!.share).toBeGreaterThan(0.9);
  });
});
