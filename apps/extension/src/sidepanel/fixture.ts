import { applyChangelog, createImportState, matchHash, MAIN_TAB, type ChangelogEntry, type DocsCommand, type DocsSignal } from "@breadcrumb/gdocs";
import type { EditEvent } from "@breadcrumb/protocol";
import { SAMPLE_SCRIPTS } from "@breadcrumb/samples";
import { fakeComments } from "../comments/fake";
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
  // ?long: two days on, the writer gives the Doc a title and adds five sections, each heading typed and each body
  // brought in as one block. The styles arrive the way Docs records them: a heading's new paragraph is set back to
  // normal text. The map then shows sections, and the questions sum up the blocks in one question.
  if (new URLSearchParams(location.search).has("long")) {
    let len = applyChangelog(createImportState(), changelog).tabs[MAIN_TAB]!.text.length;
    let t = items[items.length - 1]!.t + 3 * 86_400_000;
    const push = (cmd: DocsCommand, gap = 20_000) => changelog.push([cmd, (t += gap), WRITER, changelog.length + 1, "s", 0]);
    const style = (si: number, ei: number, ps_hd: number): DocsCommand => ({ ty: "as", st: "paragraph", si, ei, sm: { ps_hd } });
    const title = "Maps and Memory\n";
    push({ ty: "is", ibi: 1, s: title });
    push(style(1, title.length - 1, 100));
    len += title.length;
    push({ ty: "is", ibi: len + 1, s: "\n" }); // Docs' text always ends with a newline
    len += 1;
    for (const [heading, body] of LONG_SECTIONS) {
      push({ ty: "is", ibi: len, s: `\n${heading}` }, 120_000);
      push(style(len + 1, len + heading.length + 1, 2));
      len += heading.length + 1;
      push({ ty: "is", ibi: len, s: `\n${body}` });
      push(style(len + 1, len + body.length + 1, 0));
      len += body.length + 1;
    }
  }
  // While "the extension was open", it saw the external pastes happen.
  const signals: DocsSignal[] = essay
    .filter((e) => e.src === "paste-external")
    .map((e) => ({ kind: "paste", t: e.t - 800, hash: matchHash(e.ins), length: e.ins.length }));
  return { title: "My Essay", changelog, signals };
}

/** For ?long: five headed sections, each body long enough (40 words or more) to count as a large block. */
const LONG_SECTIONS: [string, string][] = [
  [
    "Sources",
    "The archive holds four charts of the harbour, drawn between 1790 and 1880. Each was made for a different reader: a navy captain, a customs officer, a railway company and a town council. Read side by side, they show less about the harbour than about what each reader needed to see in it.",
  ],
  [
    "The Shoal",
    "Only the earliest chart marks the shoal at the mouth of the river. The later surveyors either did not find it or did not trust the first one. A pilot's logbook from 1802 mentions a grounding at the same place, which suggests that the shoal was real and that it moved with the river over the next decades.",
  ],
  [
    "Names",
    "Street names change faster than coastlines. On the 1850 chart the quay is called King's Wharf; by 1880 it is Station Quay, and the old name survives only on a warehouse wall. The maps record a town that renamed itself as its trade moved from ships to trains, and they record it without comment.",
  ],
  [
    "Silences",
    "What the charts leave out is as telling as what they show. None of them marks the fishing village on the north shore, although parish records place two hundred people there in 1820. The surveyors drew what their employers paid for, and the village was of no use to a navy, a customs house or a railway.",
  ],
  [
    "Conclusion",
    "A historical map is a primary source in two senses. It is evidence of a place, and it is evidence of the people who wanted that place drawn in a certain way. Reading the four charts together lets us separate the two, and see the harbour and its readers at the same time, which no single chart can do.",
  ],
];

/** Serves the simulated Doc through the same interface the real extension uses, with a little latency. */
export function fixtureBridge(): Bridge {
  const doc = buildFixture();
  // ?as=reviewer is a reviewer's browser (another account, no live pastes); ?as=no-access is someone without edit access.
  const as = new URLSearchParams(location.search).get("as");
  const signedInUser = as === "reviewer" || as === "no-access" ? REVIEWER : WRITER;
  const access = as === "no-access" ? "no-history" : "history";
  // Each mode is a different "browser", and each variant a different Doc, so each gets its own document ID (and cache).
  const params = new URLSearchParams(location.search);
  const variant = ["rewritten", "long"].filter((v) => params.has(v));
  const docId = ["fixture-doc", as ?? "writer", ...variant].join("-");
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
        case "bc:sources":
          return { shown: true } as never;
        case "bc:line":
        case "bc:clear":
        case "bc:sources-off":
          return null as never;
        case "bc:share":
          return { opened: !new URLSearchParams(location.search).has("noshare"), summary: "Private to only me" } as never;
      }
    },
    // Live paste signals are stored on the writer's computer, so a reviewer's browser has none.
    signals: async () => (signedInUser === WRITER ? doc.signals : []),
    // The writer's browser had the Doc open, with Breadcrumb running, during the last hour of writing.
    openTimes: async () => {
      if (signedInUser !== WRITER) return [];
      const last = Math.max(...doc.changelog.filter((e) => e[2] === WRITER).map((e) => e[1]));
      return [[last - 3_600_000, last]];
    },
    onActiveTabChange: () => () => {},
    onPageEvent: () => () => {},
    reloadTab: () => location.reload(),
    openPage: (path) => void window.open(path, "_blank"),
    comments: as === "no-access" ? null : fakeComments(as),
  };
}
