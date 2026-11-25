/**
 * The summary: what the analysis says about how the text was written, in a few plain sentences, and the same story
 * paragraph by paragraph (or section by section). Rules only, no model: every sentence comes from a figure the panel
 * also shows. Like the questions, it states facts and open questions, never a verdict.
 */
import type { Analysis, PasteEntry, Span } from "@breadcrumb/analytics";
import { countWords, excerpt, isGone, paragraphNumber } from "@breadcrumb/analytics";
import { formatDuration, formatNumber, plural } from "./format";
import { GROUP_ORDER, groupOf, SOURCE_INFO, type SourceGroup, type SourceKey } from "./sources";

export interface Formatters {
  /** "Wed, Nov 18" */
  day(t: number): string;
  /** "Nov 15–22" */
  range(a: number, b: number): string;
  duration(ms: number): string;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const rangeFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export const defaultFormatters: Formatters = {
  day: (t) => dayFormat.format(t),
  range: (a, b) => rangeFormat.formatRange(a, b),
  duration: formatDuration,
};

const pct = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 100) : 0}%`;
const listFormat = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

function groupChars(spans: readonly Span[], from = 0, to = Infinity): Record<SourceGroup, number> {
  const out = Object.fromEntries(GROUP_ORDER.map((g) => [g, 0])) as Record<SourceGroup, number>;
  for (const s of spans) {
    const len = Math.min(s.end, to) - Math.max(s.start, from);
    if (len <= 0) continue;
    out[s.ann ? "annotated" : groupOf(s.src)] += len;
  }
  return out;
}

/** Characters by source (annotated text as its own source), largest first. */
function sourceChars(spans: readonly Span[], from = 0, to = Infinity): { key: SourceKey; chars: number }[] {
  const out = new Map<SourceKey, number>();
  for (const s of spans) {
    const len = Math.min(s.end, to) - Math.max(s.start, from);
    if (len <= 0) continue;
    const key: SourceKey = s.ann ? "annotated" : s.src;
    out.set(key, (out.get(key) ?? 0) + len);
  }
  return [...out].map(([key, chars]) => ({ key, chars })).sort((a, b) => b.chars - a.chars);
}

/** How a share of the text arrived, to complete "12% …". */
const ARRIVED: Record<SourceKey, string> = {
  typed: "was typed in this Doc",
  dictation: "was dictated",
  burst: "was entered all at once",
  ime: "was composed with an input method",
  autocorrect: "came from autocorrect",
  replace: "came from find and replace",
  block: "arrived in large blocks",
  "paste-internal": "was moved within the draft",
  "paste-external": "was pasted from elsewhere",
  annotated: "has a comment from the writer",
  undo: "was restored by undo",
  redo: "was restored by redo",
  private: "is from a private session",
};

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

// ---------------------------------------------------------------------------
// The summary sentences
// ---------------------------------------------------------------------------

export function describeProcess(analysis: Analysis, fmt: Formatters = defaultFormatters): string[] {
  const { pacing, rhythm, ledger, prompts, spans, text } = analysis;
  const sessions = pacing.sessions;
  if (!sessions.length) return [];
  const sentences: string[] = [];
  const words = plural(countWords(text), "word");
  const active = `${fmt.duration(pacing.totalActiveMs)} of active writing`;
  const first = sessions[0]!.start;
  const last = sessions[sessions.length - 1]!.start;

  // When, and how much time.
  if (sessions.length === 1) sentences.push(`${words}, written in one session on ${fmt.day(first)}, with ${active}.`);
  else if (sameDay(first, last)) sentences.push(`${words}, written on ${fmt.day(first)} in ${sessions.length} sessions, with ${active}.`);
  else sentences.push(`${words}, written over ${pacing.spanDays} days (${fmt.range(first, last)}) in ${sessions.length} sessions, with ${active}.`);

  // Where the text came from.
  const total = spans.reduce((n, s) => n + s.end - s.start, 0);
  const groups = groupChars(spans);
  const arrived = (["paste-external", "block"] as const).map((key) => ({ key, chars: groups[key] })).sort((a, b) => b.chars - a.chars)[0]!;
  if (total && arrived.chars / total >= 0.2) {
    const how = arrived.key === "paste-external" ? "pasted from elsewhere" : "added in large blocks";
    const entries = ledger.filter((e) => e.src === arrived.key && e.surviving > 0).sort((a, b) => b.surviving - a.surviving);
    const largest = entries[0];
    if (!largest) {
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how}.`);
    } else if (entries.every((e) => sameDay(e.t, largest.t))) {
      const pieces = entries.length === 1 ? `one passage of ${plural(largest.words, "word")}` : `${entries.length} passages`;
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how} on ${fmt.day(largest.t)}, in ${pieces}.`);
    } else {
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how}, in ${entries.length} passages.`);
      sentences.push(`The largest, ${plural(largest.words, "word")}, arrived on ${fmt.day(largest.t)}.`);
    }
    const kept = entries.reduce((n, e) => n + e.surviving, 0) / Math.max(1, entries.reduce((n, e) => n + e.chars, 0));
    if (entries.length && kept >= 0.9) sentences.push(entries.length === 1 ? "That passage is almost unchanged since." : "Those passages are almost unchanged since.");
    else if (entries.length && kept <= 0.5) sentences.push("Much of that text was cut or rewritten later.");
  } else if (total) {
    if (groups.typed / total >= 0.8) sentences.push("Nearly all of the text was typed in this Doc.");
    else {
      sentences.push(`${pct(groups.typed, total)} of the text was typed in this Doc.`);
      const rest = sourceChars(spans).filter((x) => x.key !== "typed" && x.chars / total >= 0.05);
      // Shares of the whole text, like the first one.
      if (rest.length) sentences.push(`${listFormat.format(rest.map((x) => `${pct(x.chars, total)} ${ARRIVED[x.key]}`))}.`);
    }
  }

  // How much revising.
  const r = Math.round(rhythm.deletionRatio * 100);
  sentences.push(`Revision was ${r < 10 ? "light" : r < 35 ? "moderate" : "heavy"}: ${r} characters deleted for every 100 added.`);

  // What is left to review.
  const paragraphs = [...new Set(prompts.filter((p) => p.anchor.type === "text").map((p) => paragraphNumber(text, (p.anchor as { from: number }).from)))].sort((a, b) => a - b);
  const general = prompts.length - prompts.filter((p) => p.anchor.type === "text").length;
  const about = [
    ...(paragraphs.length ? [paragraphs.length === 1 ? `paragraph ${paragraphs[0]}` : `paragraphs ${listFormat.format(paragraphs.map(String))}`] : []),
    ...(general ? ["the whole Doc"] : []),
  ];
  if (!prompts.length) sentences.push("No questions to review.");
  else sentences.push(`${prompts.length === 1 ? "One question" : `${prompts.length} questions`} to review about ${listFormat.format(about)}.`);

  return sentences;
}

// ---------------------------------------------------------------------------
// Paragraph by paragraph
// ---------------------------------------------------------------------------

export interface Passage {
  id: string;
  kind: "section" | "paragraph";
  /** A section's heading, or a paragraph's opening words. */
  title: string;
  /** The paragraph's number, counted the way the questions count it. Null for a section. */
  number: number | null;
  from: number;
  to: number;
  words: number;
  /** Characters by source, largest first: the passage's line names these. */
  sources: { key: SourceKey; chars: number }[];
  /** Start times of the sessions whose text is still here, earliest first. */
  sessions: number[];
  /** A single insertion that makes up most of the passage, if there is one. */
  block: { src: SourceGroup; words: number; t: number } | null;
  questions: number;
}

export interface PassageMap {
  kind: "sections" | "paragraphs";
  passages: Passage[];
}

interface Line {
  from: number;
  to: number;
  text: string;
  number: number;
}

/** A short line without closing punctuation, followed by more text, reads as a heading. */
function isHeading(line: Line, isLast: boolean): boolean {
  const t = line.text.trim();
  return !isLast && t.length <= 100 && countWords(t) <= 12 && !/[.!?;:,"”’)\]]$/.test(t);
}

/**
 * The text as passages with their story. With two or more headings the passages are sections (a heading and the
 * paragraphs under it); otherwise they are paragraphs.
 */
export function passageMap(analysis: Analysis): PassageMap {
  const { text, spans, prompts, pacing, ledger } = analysis;
  const lines: Line[] = [];
  let offset = 0;
  let number = 0;
  for (const raw of text.split("\n")) {
    if (raw.trim()) lines.push({ from: offset, to: offset + raw.length, text: raw, number: ++number });
    offset += raw.length + 1;
  }
  const headings = lines.filter((l, i) => isHeading(l, i === lines.length - 1));
  const useSections = headings.length >= 2;

  const ranges: { kind: Passage["kind"]; title: string; number: number | null; from: number; to: number }[] = [];
  if (useSections) {
    let current: (typeof ranges)[number] | null = null;
    for (const line of lines) {
      if (headings.includes(line)) {
        current = { kind: "section", title: line.text.trim(), number: null, from: line.from, to: line.to };
        ranges.push(current);
      } else if (current) {
        current.to = line.to;
      } else {
        current = { kind: "section", title: "Opening", number: null, from: line.from, to: line.to };
        ranges.push(current);
      }
    }
  } else {
    for (const line of lines) ranges.push({ kind: "paragraph", title: line.text.trim(), number: line.number, from: line.from, to: line.to });
  }

  const startOf = (session: number) => pacing.sessions.find((s) => s.index === session)?.start;
  return {
    kind: useSections ? "sections" : "paragraphs",
    passages: ranges.map((r, i) => {
      const inside = spans.filter((s) => s.end > r.from && s.start < r.to);
      const size = r.to - r.from;
      // The largest single traced insertion here (a paste or a block), if it is most of the passage.
      const bySeq = new Map<number, number>();
      for (const s of inside) if (s.seq !== undefined) bySeq.set(s.seq, (bySeq.get(s.seq) ?? 0) + Math.min(s.end, r.to) - Math.max(s.start, r.from));
      const [seq, seqChars] = [...bySeq].sort((a, b) => b[1] - a[1])[0] ?? [undefined, 0];
      const entry = seq === undefined ? undefined : ledger.find((e) => e.seq === seq);
      // Its words still in the text, counted the way the questions count them, so the two always agree.
      const blockWords = () =>
        countWords(inside.filter((x) => x.seq === seq).map((x) => text.slice(Math.max(x.start, r.from), Math.min(x.end, r.to))).join(" "));
      const block =
        entry && size && seqChars / size >= 0.8 ? { src: entry.src === "paste-internal" ? ("other" as const) : entry.src, words: blockWords(), t: entry.t } : null;
      const sessions = [...new Set(inside.map((s) => s.session))].map(startOf).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
      return {
        id: `p:${i}:${r.from}`,
        kind: r.kind,
        title: r.title,
        number: r.number,
        from: r.from,
        to: r.to,
        words: countWords(text.slice(r.from, r.to)),
        sources: sourceChars(inside, r.from, r.to),
        sessions,
        block,
        questions: prompts.filter((p) => p.anchor.type === "text" && p.anchor.from < r.to && p.anchor.to > r.from).length,
      };
    }),
  };
}

/** The short name of a source, for the tag on a passage. */
const TRAIT: Record<SourceKey, string> = {
  typed: "Typed",
  dictation: "Dictated",
  burst: "All at once",
  ime: "Input method",
  autocorrect: "Autocorrect",
  replace: "Replaced",
  block: "Block",
  "paste-internal": "Moved",
  "paste-external": "Pasted",
  annotated: "Commented",
  undo: "Undo",
  redo: "Redo",
  private: "Private",
};

export interface Trait {
  /** The passage's main source. */
  key: SourceKey;
  /** Its colour group (the same colours as Text sources). */
  group: SourceGroup;
  label: string;
  /** Its share of the passage, 0 to 1. */
  share: number;
}

/** The passage's main source, for a quick look at the end of its row. */
export function passageTrait(p: Passage): Trait | null {
  const lead = p.sources[0];
  if (!lead) return null;
  const total = p.sources.reduce((n, x) => n + x.chars, 0);
  return { key: lead.key, group: lead.key === "annotated" ? "annotated" : groupOf(lead.key), label: TRAIT[lead.key], share: total ? lead.chars / total : 0 };
}

/** What the writer did with pasted text: left it as it arrived, or changed some or all of it. */
export type Outcome = "unedited" | "changed";

/** At least this share still as it arrived counts as unedited. */
export const UNEDITED_SHARE = 0.9;

export function outcomeOf(e: PasteEntry): Outcome {
  return !isGone(e) && e.surviving / e.chars >= UNEDITED_SHARE ? "unedited" : "changed";
}

/** The groups, in order, with a name and a line that says what each one means. */
export const OUTCOME_INFO: Record<Outcome, { name: string; hint: string }> = {
  unedited: { name: "Pasted and unedited", hint: "Still as it arrived, or nearly." },
  changed: { name: "Pasted and revised or deleted", hint: "The writer changed some or all of it." },
};
export const OUTCOME_ORDER: readonly Outcome[] = ["unedited", "changed"];

/** For a paste that is gone, when the writer deleted its text: "Deleted Fri, Jan 16 – Sun, Jan 18, over 3 sessions." */
export function removedLine(e: PasteEntry, fmt: Formatters = defaultFormatters): string | null {
  if (!e.cut) return null;
  const [a, b] = [fmt.day(e.cut.first), fmt.day(e.cut.last)];
  return `Deleted ${a === b ? `on ${a}` : `${a} – ${b}`}${e.cut.sessions > 1 ? `, over ${e.cut.sessions} sessions` : ""}.`;
}

/**
 * What the writer wrote where a gone paste was, from the point where the paste stood: "¶4 “…in my own words…”", or
 * null when nothing was.
 */
export function placeLine(e: PasteEntry, text: string): string | null {
  if (!e.place) return null;
  const { from, to, at } = e.place;
  const mid = at > from && text.slice(from, at).trim() !== "";
  return `¶${paragraphNumber(text, from)} “${mid ? "…" : ""}${excerpt(text.slice(mid ? at : from, to), 44)}”`;
}

/** One line under a passage, beside its tag: how big an all-at-once passage was, when, the next source, questions. */
export function passageLine(p: Passage, fmt: Formatters = defaultFormatters): string {
  const parts: string[] = [];
  if (p.block) parts.push(`${plural(p.block.words, "word")} at once`, fmt.day(p.block.t));
  else {
    const total = p.sources.reduce((n, x) => n + x.chars, 0);
    const [lead, next] = p.sources;
    // The tag names the main source; the line adds the next one when the passage is a mix.
    if (lead && next && lead.chars / total < 0.8) parts.push(`${pct(next.chars, total)} ${SOURCE_INFO[next.key].label.toLowerCase()}`);
    const s = p.sessions;
    if (s.length) parts.push(`${plural(s.length, "session")}, ${s.length === 1 ? fmt.day(s[0]!) : fmt.range(s[0]!, s[s.length - 1]!)}`);
  }
  if (p.questions) parts.push(plural(p.questions, "question"));
  return parts.join(" · ");
}
