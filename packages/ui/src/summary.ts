/**
 * The summary: what the analysis says about how the text was written, in a few plain sentences, and the same story
 * paragraph by paragraph (or section by section). Rules only, no model: every sentence comes from a figure the panel
 * also shows. Like the questions, it states facts and open questions, never a verdict.
 */
import type { Analysis, PasteEntry, Span } from "@breadcrumb/analytics";
import { countWords, excerpt, isGone, paragraphNumber, placeOf, timeOn } from "@breadcrumb/analytics";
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
  burst: "came from dictation or a text expander",
  ime: "was composed with an input method",
  autocorrect: "came from autocorrect",
  replace: "came from find and replace",
  block: "appeared all at once, in large chunks",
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
  const active = `${fmt.duration(pacing.totalActiveMs)} of writing time, not counting breaks`;
  const first = sessions[0]!.start;
  const last = sessions[sessions.length - 1]!.start;

  // When, and how much time.
  // A session is one sitting: a break of 10 minutes or more starts the next one.
  if (sessions.length === 1) sentences.push(`This Doc has ${words}, written in one sitting on ${fmt.day(first)}, with ${active}.`);
  else if (sameDay(first, last)) sentences.push(`This Doc has ${words}, written on ${fmt.day(first)} in ${sessions.length} separate sittings, with ${active}.`);
  else sentences.push(`This Doc has ${words}, written over ${pacing.spanDays} days (${fmt.range(first, last)}) in ${sessions.length} separate sittings, with ${active}.`);

  // Where the text came from.
  const total = spans.reduce((n, s) => n + s.end - s.start, 0);
  const groups = groupChars(spans);
  const arrived = (["paste-external", "block"] as const).map((key) => ({ key, chars: groups[key] })).sort((a, b) => b.chars - a.chars)[0]!;
  if (total && arrived.chars / total >= 0.2) {
    const how = arrived.key === "paste-external" ? "pasted in from somewhere else" : "added all at once (not typed)";
    const entries = ledger.filter((e) => e.src === arrived.key && e.surviving > 0).sort((a, b) => b.surviving - a.surviving);
    const largest = entries[0];
    if (!largest) {
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how}.`);
    } else if (entries.every((e) => sameDay(e.t, largest.t))) {
      const pieces = entries.length === 1 ? `one chunk of ${plural(largest.words, "word")}` : `${entries.length} chunks`;
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how} on ${fmt.day(largest.t)}, in ${pieces}.`);
    } else {
      sentences.push(`${pct(arrived.chars, total)} of the text was ${how}, in ${entries.length} chunks.`);
      sentences.push(`The largest, ${plural(largest.words, "word")}, arrived on ${fmt.day(largest.t)}.`);
    }
    const kept = entries.reduce((n, e) => n + e.surviving, 0) / Math.max(1, entries.reduce((n, e) => n + e.chars, 0));
    if (entries.length && kept >= 0.9) sentences.push(entries.length === 1 ? "That chunk has barely been changed since." : "Those chunks have barely been changed since.");
    else if (entries.length && kept <= 0.5) sentences.push("Much of that text was later cut or rewritten.");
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
  sentences.push(`${r < 10 ? "There was little revising" : r < 35 ? "There was some revising" : "There was a lot of revising"}: ${plural(r, "character")} deleted for every 100 added.`);

  // What is left to review.
  // Each place by its own name ("paragraph 3", "paragraphs 3–7", "almost all of the text"), top to bottom.
  const places = prompts
    .flatMap((p) => (p.anchor.type === "text" ? [p.anchor] : []))
    .sort((a, b) => a.from - b.from)
    .map((a) => placeOf(text, a.from, a.to))
    .map((label) => label.charAt(0).toLowerCase() + label.slice(1));
  const general = prompts.length - prompts.filter((p) => p.anchor.type === "text").length;
  const about = [...new Set(places), ...(general ? ["the Doc as a whole"] : [])];
  if (!prompts.length) sentences.push("Breadcrumb found no questions for the writer. Questions below lists what it checked for.");
  else sentences.push(`Breadcrumb found ${prompts.length === 1 ? "one question" : `${prompts.length} questions`} for the writer, about ${listFormat.format(about)}. See Questions below.`);

  return sentences;
}

// ---------------------------------------------------------------------------
// Paragraph by paragraph
// ---------------------------------------------------------------------------

export interface Passage {
  id: string;
  kind: "section" | "paragraph";
  /**
   * Front matter and structure that hold little writing of their own, shown with less weight: the Doc's title, its
   * table of contents, and a heading with no text under it. "table" marks a table that stands as its own passage.
   */
  role?: "title" | "contents" | "heading" | "table";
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

/** A short line without closing punctuation reads as a heading, a title or an entry in a list of contents. */
function isShort(line: Line): boolean {
  const t = line.text.trim();
  return t.length <= 100 && countWords(t) <= 12 && !/[.!?;:,"”’)\]]$/.test(t);
}

/** Docs' tables reach the text as rows with a tab between cells. */
const isTableRow = (line: Line) => line.text.includes("\t");

/** A run of this many short lines or more is a list, not a series of headings. */
const LIST_RUN = 4;

/** Letters only, lower-cased: an entry in a list of contents without its number or page. */
const lettersOf = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");

/** An entry in a list of contents names a heading further down: the same words, or the start of them. */
function namesLine(entry: Line, later: readonly Line[]): boolean {
  const a = lettersOf(entry.text);
  if (a.length < 4) return false;
  return later.some((l) => {
    const b = lettersOf(l.text);
    return b === a || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)));
  });
}

/**
 * The Doc's titles and headings, from its paragraph styles. `at` is the index of the newline that ends the paragraph,
 * so each entry finds its line exactly.
 */
export interface OutlineEntry {
  at: number;
  kind: "title" | "subtitle" | "heading";
}

type LineRole = "body" | "table" | "title" | "contents" | "list" | "heading";

/**
 * What each line is. Tables are never headings. With the Doc's paragraph styles, its titles and headings are what the
 * writer styled them as. Without them, a short first line with more text after it is the title, and the short lines
 * that are left are headings (the last line never is). Either way, a run of short lines before the first full
 * paragraph is a table of contents when its entries name lines further down. Otherwise a long run is a list.
 */
function lineRoles(lines: Line[], styled: ReadonlyMap<number, OutlineEntry["kind"]> | null): LineRole[] {
  const roles: LineRole[] = lines.map((l) => {
    if (isTableRow(l)) return "table";
    const kind = styled?.get(l.to);
    return kind === "heading" ? "heading" : kind ? "title" : "body";
  });
  if (lines.length > 1 && roles[0] === "body" && isShort(lines[0]!)) roles[0] = "title";
  const firstParagraph = lines.findIndex((l, i) => roles[i] === "body" && !isShort(l));
  for (let i = 0; i < lines.length; ) {
    if (roles[i] !== "body" || !isShort(lines[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < lines.length && roles[j] === "body" && isShort(lines[j]!)) j++;
    const frontMatter = firstParagraph < 0 || i < firstParagraph;
    // Without styles, the short line just before the first paragraph is that paragraph's heading, not part of the run.
    const end = !styled && frontMatter && j === firstParagraph ? j - 1 : j;
    const run = lines.slice(i, end);
    const named = run.filter((l) => namesLine(l, lines.slice(end))).length;
    if (frontMatter && run.length >= 2 && named * 2 >= run.length) for (let k = i; k < end; k++) roles[k] = "contents";
    else if (run.length >= LIST_RUN) for (let k = i; k < end; k++) roles[k] = "list";
    i = j;
  }
  if (!styled) {
    lines.forEach((l, i) => {
      if (roles[i] === "body" && isShort(l) && i < lines.length - 1) roles[i] = "heading";
    });
  }
  return roles;
}

/**
 * The text as passages with their story. With two or more headings the passages are sections (a heading and the
 * paragraphs under it); otherwise they are paragraphs. `outline` is the Doc's paragraph styles, when the source of the
 * text records them (Google Docs does); without it, titles and headings are recognized by their shape.
 */
export function passageMap(analysis: Analysis, outline?: readonly OutlineEntry[]): PassageMap {
  const { text, spans, prompts, pacing, ledger } = analysis;
  const lines: Line[] = [];
  let offset = 0;
  let number = 0;
  for (const raw of text.split("\n")) {
    if (raw.trim()) lines.push({ from: offset, to: offset + raw.length, text: raw, number: ++number });
    offset += raw.length + 1;
  }
  // Only styles that still sit at the end of a line count: the outline and the text can be a moment apart.
  const ends = new Set(lines.map((l) => l.to));
  const fitting = (outline ?? []).filter((o) => ends.has(o.at));
  const styled = fitting.length ? new Map(fitting.map((o) => [o.at, o.kind])) : null;
  const roles = lineRoles(lines, styled);
  const useSections = roles.filter((r) => r === "heading").length >= 2;

  type Range = { kind: Passage["kind"]; role?: Passage["role"]; title: string; number: number | null; from: number; to: number };
  const ranges: Range[] = [];
  // The title and the table of contents stand apart, with less weight, in either view.
  const frontMatter = (line: Line, role: LineRole, last: Range | undefined): boolean => {
    if (role === "title") {
      // A subtitle joins the title just above it.
      if (last?.role === "title") {
        last.to = line.to;
        return true;
      }
      ranges.push({ kind: useSections ? "section" : "paragraph", role: "title", title: line.text.trim(), number: useSections ? null : line.number, from: line.from, to: line.to });
      return true;
    }
    if (role === "contents") {
      if (last?.role === "contents") last.to = line.to;
      // A heading right above the list ("Contents", say) is the list's own title: one row, not two.
      else if (last && (last.role === "heading" || (last.kind === "section" && !last.role && last.title !== "Opening")) && !text.slice(last.from, last.to).includes("\n")) {
        Object.assign(last, { role: "contents", title: "Contents", number: null, to: line.to });
      } else ranges.push({ kind: useSections ? "section" : "paragraph", role: "contents", title: "Contents", number: null, from: line.from, to: line.to });
      return true;
    }
    return false;
  };
  if (useSections) {
    let current: Range | null = null;
    lines.forEach((line, i) => {
      const role = roles[i]!;
      if (frontMatter(line, role, ranges[ranges.length - 1])) {
        current = null;
      } else if (role === "heading") {
        current = { kind: "section", title: line.text.trim(), number: null, from: line.from, to: line.to };
        ranges.push(current);
      } else if (current) {
        current.to = line.to;
      } else {
        current = { kind: "section", title: "Opening", number: null, from: line.from, to: line.to };
        ranges.push(current);
      }
    });
    // A heading with nothing under it (a part title above a chapter heading, say) holds no writing of its own.
    for (const r of ranges) if (!r.role && r.title !== "Opening" && r.to === r.from + text.slice(r.from, r.to).split("\n")[0]!.length) r.role = "heading";
  } else {
    lines.forEach((line, i) => {
      const role = roles[i]!;
      const last = ranges[ranges.length - 1];
      if (frontMatter(line, role, last)) return;
      if (role === "table") {
        // A table is one passage, not one per row.
        if (last?.role === "table") last.to = line.to;
        else ranges.push({ kind: "paragraph", role: "table", title: "Table", number: null, from: line.from, to: line.to });
        return;
      }
      // A heading on its own (one heading is too few for sections) is labelled with its words, not a number.
      if (role === "heading") ranges.push({ kind: "paragraph", role: "heading", title: line.text.trim(), number: null, from: line.from, to: line.to });
      else ranges.push({ kind: "paragraph", title: line.text.trim(), number: line.number, from: line.from, to: line.to });
    });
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
        ...(r.role ? { role: r.role } : {}),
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
  burst: "Dictation",
  ime: "Input method",
  autocorrect: "Autocorrect",
  replace: "Replaced",
  block: "All at once",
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
  unedited: { name: "Not changed since", hint: "Still as it arrived, or nearly." },
  changed: {
    name: "Changed or deleted since",
    hint: "The writer rewrote or deleted this text after it arrived. Each row shows how the text arrived, and tells what is in the Doc now.",
  },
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

/**
 * The writing time spent on each passage, ms. Each passage reaches to the start of the next (the first from the top of
 * the Doc, the last to its end), so blank lines and line breaks belong to a passage and every minute is counted once.
 */
export function passageTimes(map: PassageMap, analysis: Analysis): { passage: Passage; ms: number }[] {
  const end = analysis.text.length;
  return map.passages.map((passage, i) => ({
    passage,
    ms: timeOn(analysis.timeSpent, i === 0 ? 0 : passage.from, map.passages[i + 1]?.from ?? end),
  }));
}
