import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { replay } from "@breadcrumb/protocol";
import {
  applyChangelog,
  applyLateSignals,
  createImportState,
  displayText,
  ImportError,
  MAIN_TAB,
  matchHash,
  orderedTabs,
  parseRevisionsResponse,
  type ChangelogEntry,
  type DocsCommand,
} from "../src";

const T0 = Date.UTC(2026, 9, 11, 17);
const is = (ibi: number, s: string): DocsCommand => ({ ty: "is", ibi, s });
const ds = (si: number, ei: number): DocsCommand => ({ ty: "ds", si, ei });
const nm = (tab: string, c: DocsCommand): DocsCommand => ({ ty: "nm", nmr: ["ksm", tab], nmc: c });
const mlti = (...mts: DocsCommand[]): DocsCommand => ({ ty: "mlti", mts });
const entries = (...cmds: DocsCommand[]): ChangelogEntry[] => cmds.map((c, i) => [c, T0 + i * 400, "user-1", i + 1, "session", i]);

describe("parseRevisionsResponse", () => {
  it("strips Google's guard prefix", () => {
    const body = `)]}'\n${JSON.stringify({ changelog: [[is(1, "Hi"), T0, "u", 1, "s", 0]], chunkedSnapshot: [] })}`;
    expect(parseRevisionsResponse(body).changelog).toHaveLength(1);
  });
  it("rejects data that has changed shape", () => {
    expect(() => parseRevisionsResponse(`)]}'\n{"something":"else"}`)).toThrow(/changed how it stores the edit history/);
    expect(() => parseRevisionsResponse("<html>")).toThrow(/did not expect/);
  });
});

describe("applyChangelog", () => {
  it("turns typing batches into typed events that replay to the text", () => {
    const state = applyChangelog(createImportState(), entries(is(1, "Th"), is(3, "is "), is(6, "is"), ds(6, 7), is(6, "was")));
    const tab = state.tabs[MAIN_TAB]!;
    expect(tab.text).toBe("This was");
    expect(replay(tab.events)).toBe(tab.text);
    expect(tab.events.map((e) => e.src)).toEqual(["typed", "typed", "typed", "delete", "typed"]);
    expect(state.lastRevision).toBe(5);
  });

  it("labels a large insertion with no signal as a block, never a paste", () => {
    const state = applyChangelog(createImportState(), entries(is(1, "A whole paragraph that arrived at once, from somewhere.")));
    expect(state.tabs[MAIN_TAB]!.events[0]!.src).toBe("block");
  });

  it("labels text that already existed in the Doc as moved", () => {
    const sentence = "This sentence will be cut and pasted back.";
    const state = applyChangelog(createImportState(), entries(is(1, sentence), ds(1, sentence.length), is(1, sentence)));
    expect(state.tabs[MAIN_TAB]!.events.map((e) => e.src)).toEqual(["block", "delete", "paste-internal"]);
  });

  it("uses a live paste signal with matching text, within the time window, once", () => {
    const text = "Quoted from a source, pasted while the extension was open.";
    const signal = { kind: "paste" as const, t: T0 + 30_000, hash: matchHash(text.replace(/ /g, "  ")), length: text.length };
    const state = applyChangelog(createImportState(), entries(is(1, text), is(1, `${text}!`), is(1, text)), [signal]);
    const srcs = state.tabs[MAIN_TAB]!.events.map((e) => e.src);
    expect(srcs[0]).toBe("paste-external");
    expect(srcs[2]).toBe("paste-internal"); // the same text again is now a copy of existing text
    expect(state.usedSignals).toHaveLength(1);
  });

  it("ignores a matching signal far outside the time window", () => {
    const text = "Pasted text, but the signal is from another day entirely.";
    const signal = { kind: "paste" as const, t: T0 + 2 * 86_400_000, hash: matchHash(text), length: text.length };
    expect(applyChangelog(createImportState(), entries(is(1, text)), [signal]).tabs[MAIN_TAB]!.events[0]!.src).toBe("block");
  });

  it("labels IME commits seen live as input method", () => {
    const text = "これは日本語の文章です。";
    const signal = { kind: "ime" as const, t: T0, hash: matchHash(text), length: text.length };
    expect(applyChangelog(createImportState(), entries(is(1, text)), [signal]).tabs[MAIN_TAB]!.events[0]!.src).toBe("ime");
  });

  it("routes edits to Docs tabs and picks up tab titles", () => {
    const state = applyChangelog(
      createImportState(),
      entries(
        is(1, "Main"),
        // Real Docs sends positional arrays...
        { ty: "mkch", d: [[1, "Draft"]] },
        { ty: "ac", d: ["t.abc", [1, "Tab 2"], [1]] },
        mlti(nm("t.abc", is(1, "Other")), nm("t.abc", { ty: "as", st: "text", si: 0, ei: 1, sm: {} })),
        // ...and the parser also accepts the same records keyed by position.
        { ty: "ucp", d: { "0": "t.abc", "1": { "0": {}, "1": { "0": 1, "1": "Notes" } } } },
      ),
    );
    expect(orderedTabs(state).map((t) => [t.id, t.title, t.text])).toEqual([
      [MAIN_TAB, "Draft", "Main"],
      ["t.abc", "Notes", "Other"],
    ]);
  });

  it("maps Docs' structural control characters one-to-one, so positions still line up", () => {
    const raw = "Row\u0012\u001cA\u001cB\u000bline";
    expect(displayText(raw)).toBe("Row\n\tA\tB\nline");
    expect(displayText(raw)).toHaveLength(raw.length);
  });

  it("refuses gaps in the revision sequence and edits outside the text", () => {
    const gap: ChangelogEntry[] = [[is(1, "a"), T0, "u", 2, "s", 0]];
    expect(() => applyChangelog(createImportState(), gap)).toThrow(ImportError);
    expect(() => applyChangelog(createImportState(), entries(ds(1, 3)))).toThrow(/outside the document/);
  });

  it("records each author", () => {
    const log: ChangelogEntry[] = [
      [is(1, "Hi"), T0, "student", 1, "s", 0],
      [is(3, " there"), T0 + 1000, "peer", 2, "s", 1],
    ];
    const state = applyChangelog(createImportState(), log);
    expect(state.authors).toEqual(["student", "peer"]);
    expect(state.tabs[MAIN_TAB]!.eventAuthors).toEqual([0, 1]);
  });
});

/** Random Docs histories across several tabs, built against a model so every command is valid. */
const historyArb = fc
  .array(
    fc.record({
      tab: fc.constantFrom(MAIN_TAB, "t.a", "t.b"),
      kind: fc.constantFrom("is", "is", "ds"),
      at: fc.double({ min: 0, max: 1, noNaN: true }),
      len: fc.double({ min: 0, max: 1, noNaN: true }),
      text: fc.oneof(fc.string({ minLength: 1, maxLength: 4 }), fc.string({ minLength: 11, maxLength: 60 }), fc.constantFrom("\u0012\u001cx\u001c", "\u000b", "\n")),
      group: fc.boolean(),
    }),
    { minLength: 1, maxLength: 80 },
  )
  .map((ops) => {
    const model: Record<string, string> = {};
    const log: ChangelogEntry[] = [];
    let pending: DocsCommand[] = [];
    const flush = () => {
      if (!pending.length) return;
      const cmd = pending.length === 1 ? pending[0]! : mlti(...pending);
      log.push([cmd, T0 + log.length * 500, "u", log.length + 1, "s", log.length]);
      pending = [];
    };
    for (const op of ops) {
      const text = model[op.tab] ?? "";
      const wrap = (c: DocsCommand) => (op.tab === MAIN_TAB ? c : nm(op.tab, c));
      if (op.kind === "is" || text.length === 0) {
        const ibi = 1 + Math.min(text.length, Math.floor(op.at * (text.length + 1)));
        pending.push(wrap(is(ibi, op.text)));
        model[op.tab] = text.slice(0, ibi - 1) + op.text + text.slice(ibi - 1);
      } else {
        const si = 1 + Math.min(text.length - 1, Math.floor(op.at * text.length));
        const ei = si + Math.floor(op.len * (text.length - si));
        pending.push(wrap(ds(si, ei)));
        model[op.tab] = text.slice(0, si - 1) + text.slice(ei);
      }
      if (!op.group) flush();
    }
    flush();
    return { log, model };
  });

describe("properties", () => {
  it("every tab's events replay exactly to Docs' own text (in display form)", () => {
    fc.assert(
      fc.property(historyArb, ({ log, model }) => {
        const state = applyChangelog(createImportState(), log);
        for (const [id, raw] of Object.entries(model)) {
          const tab = state.tabs[id]!;
          expect(tab.text).toBe(displayText(raw));
          expect(replay(tab.events)).toBe(tab.text);
          tab.events.forEach((e, i) => i && expect(e.seq).toBe(tab.events[i - 1]!.seq + 1));
        }
      }),
      { numRuns: 300 },
    );
  });

  it("importing in chunks gives the same result as importing everything at once", () => {
    fc.assert(
      fc.property(historyArb, fc.nat(), ({ log }, cut) => {
        const k = cut % (log.length + 1);
        const once = applyChangelog(createImportState(), log);
        const chunked = applyChangelog(applyChangelog(createImportState(), log.slice(0, k)), log.slice(Math.max(0, k - 3)));
        expect(JSON.stringify(chunked)).toBe(JSON.stringify(once));
      }),
      { numRuns: 200 },
    );
  });
});

describe("applyLateSignals", () => {
  it("upgrades a block once its paste signal arrives after the import", () => {
    const text = "A paragraph pasted just before the panel checked for changes.";
    const state = applyChangelog(createImportState(), entries(is(1, text)));
    expect(state.tabs[MAIN_TAB]!.events[0]!.src).toBe("block");
    const signal = { kind: "paste" as const, t: T0 + 2_000, hash: matchHash(text), length: text.length };
    expect(applyLateSignals(state, [signal])).toBe(1);
    expect(state.tabs[MAIN_TAB]!.events[0]!.src).toBe("paste-external");
    expect(applyLateSignals(state, [signal])).toBe(0); // each signal is used once
  });

  it("leaves blocks alone when no signal matches", () => {
    const state = applyChangelog(createImportState(), entries(is(1, "Text that arrived in one block from somewhere.")));
    const other = { kind: "paste" as const, t: T0, hash: matchHash("something else entirely"), length: 23 };
    expect(applyLateSignals(state, [other])).toBe(0);
    expect(state.tabs[MAIN_TAB]!.events[0]!.src).toBe("block");
  });
});
