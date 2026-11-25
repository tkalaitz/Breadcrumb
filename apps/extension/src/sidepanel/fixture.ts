import { matchHash, MAIN_TAB, type ChangelogEntry, type DocsCommand, type DocsSignal } from "@breadcrumb/gdocs";
import type { EditEvent } from "@breadcrumb/protocol";
import { SAMPLE_SCRIPTS } from "@breadcrumb/samples";
import type { Bridge } from "./bridge";

const WRITER = "00000000000000000001";
const PEER = "00000000000000000002";
const REVIEWER = "00000000000000000003";

/**
 * A simulated Google Doc for developing the panel outside Chrome. Built from two sample writers, converted into
 * Docs' revision format the way Docs records it (typing batched every ~400 ms), across two Docs tabs.
 */
function toDocsCommands(events: EditEvent[], tab: string): { t: number; cmd: DocsCommand; event: EditEvent }[] {
  const wrap = (c: DocsCommand): DocsCommand => (tab === MAIN_TAB ? c : { ty: "nm", nmr: ["ksm", tab], nmc: c });
  const out: { t: number; cmd: DocsCommand; event: EditEvent; batch?: { pos: number; text: string; start: number } }[] = [];
  for (const e of events) {
    const last = out[out.length - 1];
    const typed = e.src === "typed" && e.del === 0 && e.ins.length === 1;
    if (typed && last?.batch && e.pos === last.batch.pos + last.batch.text.length && e.t - last.batch.start < 400) {
      last.batch.text += e.ins;
      last.cmd = wrap({ ty: "is", ibi: last.batch.pos + 1, s: last.batch.text });
      continue;
    }
    if (e.del) out.push({ t: e.t, event: e, cmd: wrap({ ty: "ds", si: e.pos + 1, ei: e.pos + e.del }) });
    if (e.ins) {
      out.push({
        t: e.t,
        event: e,
        cmd: wrap({ ty: "is", ibi: e.pos + 1, s: e.ins }),
        ...(typed ? { batch: { pos: e.pos, text: e.ins, start: e.t } } : {}),
      });
    }
  }
  return out;
}

export function buildFixture(): { title: string; changelog: ChangelogEntry[]; signals: DocsSignal[] } {
  const essay = SAMPLE_SCRIPTS.find((s) => s.id === "external-paste")!.run().w.events;
  const notes = SAMPLE_SCRIPTS.find((s) => s.id === "iterative-reviser")!.run().w.events;
  const items = [...toDocsCommands(essay, MAIN_TAB), ...toDocsCommands(notes, "t.notes")].sort((a, b) => a.t - b.t);
  const header: DocsCommand[] = [
    { ty: "mkch", d: [[1, "Essay"]] },
    { ty: "ac", d: ["t.notes", [1, "Earlier draft"], [1]] },
  ];
  const first = items[0]!.t - 60_000;
  const changelog: ChangelogEntry[] = [
    ...header.map((cmd, i): ChangelogEntry => [cmd, first + i, WRITER, i + 1, "s", i]),
    ...items.map(({ t, cmd }, i): ChangelogEntry => [cmd, t, WRITER, header.length + i + 1, "s", i]),
  ];
  // A peer fixes a typo in the essay a day later, so the Doc has a second editor.
  const essayLength = essay.reduce((n, e) => n + e.ins.length - e.del, 0);
  changelog.push([{ ty: "is", ibi: essayLength + 1, s: "!" }, items[items.length - 1]!.t + 86_400_000, PEER, changelog.length + 1, "s", 0]);
  // ?rewritten: later, the writer deletes the second paste and writes the passage in their own words, so the pastes
  // list has a row whose text is all gone.
  if (new URLSearchParams(location.search).has("rewritten")) {
    const pasted = essay.filter((e) => e.src === "paste-external")[1]!.ins;
    const text = essay.reduce((t, e) => t.slice(0, e.pos) + e.ins + t.slice(e.pos + e.del), "");
    const at = text.indexOf(pasted);
    const t = items[items.length - 1]!.t + 2 * 86_400_000;
    changelog.push([{ ty: "ds", si: at + 1, ei: at + pasted.length }, t, WRITER, changelog.length + 1, "s", 0]);
    changelog.push([{ ty: "is", ibi: at + 1, s: "My own account of the shoal, rewritten. " }, t + 60_000, WRITER, changelog.length + 1, "s", 0]);
  }
  // While "the extension was open", it saw the external pastes happen.
  const signals: DocsSignal[] = essay
    .filter((e) => e.src === "paste-external")
    .map((e) => ({ kind: "paste", t: e.t - 800, hash: matchHash(e.ins), length: e.ins.length }));
  return { title: "The Margins (simulated Doc)", changelog, signals };
}

/** Serves the simulated Doc through the same interface the real extension uses, with a little latency. */
export function fixtureBridge(): Bridge {
  const doc = buildFixture();
  // ?as=reviewer shows the reviewer's view; ?as=no-access shows what someone without edit access gets.
  const as = new URLSearchParams(location.search).get("as");
  const signedInUser = as === "reviewer" || as === "no-access" ? REVIEWER : WRITER;
  const access = as === "no-access" ? "no-history" : "history";
  // Each mode is a different "browser", so each gets its own document ID (and its own cache).
  const docId = `fixture-doc-${as ?? "writer"}`;
  const wait = () => new Promise((r) => setTimeout(r, 120));
  return {
    activeTab: async () => ({ tabId: 1, docId }),
    async request(_tabId, req) {
      await wait();
      switch (req.type) {
        case "bc:info":
          return { docId, title: doc.title, docsTab: null, signedInUser, access } as never;
        case "bc:latest":
          return { latest: doc.changelog.length } as never;
        case "bc:range":
          return { changelog: doc.changelog.filter((e) => e[3] >= req.start && e[3] <= req.end) } as never;
        // There's no Doc page beside the simulated panel: pretend every passage is found, so the panel's half of the
        // line can be seen. "?missing" shows the message for a passage that can't be found.
        case "bc:highlight":
          return (new URLSearchParams(location.search).has("missing") ? { found: false, reason: "missing" } : { found: true }) as never;
        case "bc:line":
        case "bc:clear":
          return null as never;
        case "bc:share":
          return { opened: !new URLSearchParams(location.search).has("noshare"), summary: "Private to only me" } as never;
      }
    },
    // Live paste signals are stored on the writer's computer, so a reviewer's browser has none.
    signals: async () => (signedInUser === WRITER ? doc.signals : []),
    onActiveTabChange: () => () => {},
    onPageEvent: () => () => {},
    reloadTab: () => location.reload(),
    openPage: (path) => void window.open(path, "_blank"),
  };
}
