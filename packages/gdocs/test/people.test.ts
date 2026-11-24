import { describe, expect, it } from "vitest";
import { applyChangelog, contributions, createImportState, MAIN_TAB, parseSignedInUser, perspectiveFor, signedInShare, type ChangelogEntry } from "../src";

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

describe("contributions and perspective", () => {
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

  it("shows the writer's view to the main writer and the reviewer's view to someone who only fixed a typo", () => {
    expect(perspectiveFor(state, tab, "student")).toBe("writer");
    expect(perspectiveFor(state, tab, "teacher")).toBe("reviewer");
    expect(perspectiveFor(state, tab, "someone-else")).toBe("reviewer");
  });

  it("treats a meaningful co-author as a writer", () => {
    const shared = applyChangelog(createImportState(), log(["a", "x".repeat(70)], ["b", "y".repeat(30)]));
    expect(perspectiveFor(shared, shared.tabs[MAIN_TAB], "b")).toBe("writer");
  });

  it("falls back to the writer's view when the signed-in user is unknown", () => {
    expect(perspectiveFor(state, tab, null)).toBe("writer");
  });
});

describe("signedInShare", () => {
  const state = applyChangelog(createImportState(), log(["a", "x".repeat(75)], ["b", "y".repeat(25)]));
  const tab = state.tabs[MAIN_TAB];
  it("reports the signed-in account's share, 0 for non-writers, null when unknown", () => {
    expect(signedInShare(state, tab, "a")).toBe(0.75);
    expect(signedInShare(state, tab, "c")).toBe(0);
    expect(signedInShare(state, tab, null)).toBeNull();
  });
});
