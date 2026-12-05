/**
 * Times each stage of the panel's pipeline on a synthetic history the size of a ~100-page Doc. Not a test: run it by
 * hand with `npx tsx scripts/bench-large.ts` to see where the time goes.
 */
import { analyze, viewsFromEvents, Replay } from "@breadcrumb/analytics";
import { applyChangelog, createImportState, orderedTabs, outlineOf, type ChangelogEntry, type DocsCommand } from "@breadcrumb/gdocs";
import { describeProcess, passageMap, passageTimes } from "../packages/ui/src/summary";
import { landmarksOf } from "../packages/ui/src/landmarks";

const TARGET_CHARS = Number(process.env.CHARS ?? 300_000);
const WORDS = "the of harbour chart map river town survey shoal quay navy customs railway village record evidence reader drawn place source council trade ships trains name street coast parish north shore archive pilot logbook".split(" ");
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const sentence = (n: number) => Array.from({ length: n }, () => pick(WORDS)).join(" ") + ". ";

const log: ChangelogEntry[] = [];
let t = Date.UTC(2025, 1, 3, 9);
let len = 1; // Docs text always ends with "\n"
const push = (cmd: DocsCommand, gap: number) => log.push([cmd, (t += gap), "u1", log.length + 1, "s", 0]);

let sinceHeading = 0;
let sinceNewline = 0;
let session = 0;
while (len < TARGET_CHARS) {
  // A session of typing, mostly at the end, with small fixes and the odd block.
  session++;
  const stop = len + 3000 + rnd() * 4000;
  let at = len - 1;
  while (len < stop) {
    const r = rnd();
    if (r < 0.004) {
      const s = sentence(150);
      push({ ty: "is", ibi: at + 1, s }, 5000);
      len += s.length; at += s.length;
    } else if (r < 0.07 && at > 20) {
      const n = 1 + Math.floor(rnd() * 12);
      push({ ty: "ds", si: at - n + 1, ei: at }, 400);
      len -= n; at -= n;
    } else {
      let s = sentence(1 + Math.floor(rnd() * 2)).slice(0, 2 + Math.floor(rnd() * 4));
      sinceNewline += s.length;
      if (sinceNewline > 600) { s += "\n"; sinceNewline = 0; }
      push({ ty: "is", ibi: at + 1, s }, 370);
      len += s.length; at += s.length;
      sinceHeading += s.length;
      if (sinceHeading > 8000 && s.endsWith("\n")) {
        const h = `Section ${session}\n`;
        push({ ty: "is", ibi: at + 1, s: h }, 2000);
        push({ ty: "as", st: "paragraph", si: at + 1, ei: at + h.length - 1, sm: { ps_hd: 2 } } as DocsCommand, 300);
        len += h.length; at += h.length; sinceHeading = 0;
      }
    }
  }
  t += (rnd() < 0.3 ? 86_400_000 : 3 * 3_600_000);
}

const time = <T,>(label: string, f: () => T): T => {
  const a = performance.now();
  const v = f();
  console.log(`${label.padEnd(34)} ${(performance.now() - a).toFixed(0).padStart(7)} ms`);
  return v;
};

console.log(`${log.length} revisions, ${len} chars, ${session} sessions`);
const state = createImportState();
time("applyChangelog (chunks of 500)", () => {
  for (let i = 0; i < log.length; i += 500) applyChangelog(state, log.slice(i, i + 500));
});
const tab = time("orderedTabs", () => orderedTabs(state))[0]!;
console.log(`${tab.events.length} events`);
const views = time("viewsFromEvents", () => viewsFromEvents(tab.events));
const analysis = time("analyze", () => analyze(views, { annotations: [] }));
time("analyze (2nd run, as on each poll)", () => analyze(viewsFromEvents(tab.events), { annotations: [] }));
time("new Replay", () => new Replay(analysis.views));
const outline = time("outlineOf", () => outlineOf(tab));
const map = time("passageMap", () => passageMap(analysis, outline));
console.log(`${map.passages.length} ${map.kind}, ${analysis.spans.length} spans, ${analysis.ledger.length} ledger rows`);
time("passageTimes", () => passageTimes(map, analysis));
time("describeProcess", () => describeProcess(analysis));
time("landmarksOf", () => landmarksOf(analysis.text));
time("sourceParts for every passage", () => {
  for (const p of map.passages) {
    const sorted = [...analysis.spans].sort((a, b) => a.start - b.start);
    let n = 0;
    for (const s of sorted) if (s.end > p.from && s.start < p.to) n++;
  }
});
time("structuredClone(state) ~ IndexedDB save", () => structuredClone(state));

// Inside analyze: which part costs what.
import { buildAuthorship } from "../packages/analytics/src/authorship";
import { pasteLedger } from "../packages/analytics/src/ledger";
import { revisionRhythm } from "../packages/analytics/src/rhythm";
import { pacing } from "../packages/analytics/src/pacing";
import { revisionHeatmap } from "../packages/analytics/src/heatmap";
const au = time("  buildAuthorship", () => buildAuthorship(views, []));
time("  revisionRhythm", () => revisionRhythm(views));
time("  pasteLedger", () => pasteLedger(views, au.spans, [], { text: au.text, cuts: au.cuts }));
time("  pacing", () => pacing(views, {}));
time("  revisionHeatmap", () => revisionHeatmap(views));
