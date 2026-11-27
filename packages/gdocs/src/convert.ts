import type { EditEvent, Source } from "@breadcrumb/protocol";
import { displayText, MAIN_TAB, type ChangelogEntry, type DocsCommand } from "./format";
import { matchHash } from "./match";

/** A revision inserting at most this many characters is treated as typing (Docs batches keystrokes every ~0.4 s). */
export const TYPED_BATCH_MAX = 10;
/** Copies shorter than this aren't checked against existing text (too many coincidental matches). */
const MIN_COPY_CHARS = 20;
/** How far apart a live paste signal and Google's revision timestamp may be (covers clock skew and save delays). */
export const SIGNAL_WINDOW_MS = 10 * 60 * 1000;
const RECENT_DELETIONS = 50;

/** Something the extension saw happen in the Docs tab while it was open. Holds a hash, never the text. */
export interface DocsSignal {
  kind: "paste" | "drop" | "ime";
  /** Device clock, ms. */
  t: number;
  /** matchHash() of the text involved. */
  hash: string;
  length: number;
}

export interface TabState {
  id: string;
  title?: string;
  /** Current text (display form). Always equals replay(events). */
  text: string;
  events: EditEvent[];
  /** Index into ImportState.authors for each event. */
  eventAuthors: number[];
  /** Paragraphs styled as a title, subtitle or heading, sorted by position. */
  styles: ParagraphStyle[];
}

/**
 * A paragraph with a Docs paragraph style other than normal text. `at` is the index in `text` of the newline that ends
 * the paragraph. `level` is the value Docs records: 1 to 6 for Heading 1 to 6, 100 for Title, 101 for Subtitle.
 */
export interface ParagraphStyle {
  at: number;
  level: number;
}

/** What a paragraph style means for a reader: the Doc's title (or subtitle), or a heading. */
export interface Outline {
  at: number;
  kind: "title" | "subtitle" | "heading";
  level: number;
}

export const TITLE_LEVEL = 100;
export const SUBTITLE_LEVEL = 101;

/** The tab's titles and headings, top to bottom. */
export function outlineOf(tab: TabState): Outline[] {
  return tab.styles.map(({ at, level }) => ({ at, level, kind: level === TITLE_LEVEL ? "title" : level === SUBTITLE_LEVEL ? "subtitle" : "heading" }));
}

/** 2 adds paragraph styles. A cached state of an older version is read again from the start. */
export const IMPORT_VERSION = 2;

export interface ImportState {
  version: typeof IMPORT_VERSION;
  lastRevision: number;
  /** Google account IDs (opaque) that edited the Doc, in order of first edit. */
  authors: string[];
  tabs: Record<string, TabState>;
  /** Recently deleted runs, so text cut and pasted back is recognized as moved. */
  recentDeletions: string[];
  /** Signals already matched to a revision. */
  usedSignals: string[];
}

export class ImportError extends Error {
  override name = "ImportError";
  constructor(
    message: string,
    readonly revision: number,
  ) {
    super(message);
  }
}

export function createImportState(): ImportState {
  return { version: IMPORT_VERSION, lastRevision: 0, authors: [], tabs: {}, recentDeletions: [], usedSignals: [] };
}

const signalKey = (s: DocsSignal) => `${s.t}:${s.hash}`;

type Flat =
  | { op: "insert"; tab: string; index: number; text: string }
  | { op: "delete"; tab: string; from: number; to: number }
  | { op: "tab"; tab: string; title?: string }
  | { op: "style"; tab: string; from: number; to: number; level: number };

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const arr = (v: unknown): unknown[] | undefined => (Array.isArray(v) ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** Element `i` of a positional record, which Docs sends as an array (and occasionally as an object keyed "0", "1", …). */
const at = (v: unknown, i: number): unknown => (Array.isArray(v) ? v[i] : obj(v)?.[String(i)]);

/** Tab titles appear as `[1, "Title"]`. */
const titleOf = (v: unknown): string | undefined => str(at(v, 1));

function flatten(cmd: DocsCommand, tab: string, out: Flat[]): void {
  switch (cmd.ty) {
    case "nm": {
      const target = str(arr(cmd.nmr)?.[1]);
      const inner = obj(cmd.nmc) as DocsCommand | undefined;
      if (target && inner?.ty) flatten(inner, target, out);
      return;
    }
    case "mlti":
      for (const c of arr(cmd.mts) ?? []) if (obj(c)?.ty) flatten(c as DocsCommand, tab, out);
      return;
    case "is":
      if (typeof cmd.ibi === "number" && typeof cmd.s === "string") out.push({ op: "insert", tab, index: cmd.ibi, text: cmd.s });
      return;
    case "ds":
      if (typeof cmd.si === "number" && typeof cmd.ei === "number") out.push({ op: "delete", tab, from: cmd.si, to: cmd.ei });
      return;
    case "as": {
      // A paragraph style: sm.ps_hd is 0 for normal text, 1 to 6 for headings, 100 for Title, 101 for Subtitle.
      const level = obj(cmd.sm)?.ps_hd;
      if (cmd.st === "paragraph" && typeof level === "number" && typeof cmd.si === "number" && typeof cmd.ei === "number") {
        out.push({ op: "style", tab, from: cmd.si, to: cmd.ei, level });
      }
      return;
    }
    // Tab structure. Shapes observed in real Docs (see the spike notes); anything unexpected is ignored (titles are cosmetic).
    case "ac": {
      // d = [newTabId, [1, title], [index]]
      const id = str(at(cmd.d, 0));
      if (id) out.push({ op: "tab", tab: id, title: titleOf(at(cmd.d, 1)) });
      return;
    }
    case "mkch": {
      // d = [[1, title]]: the Doc gets tabs; the original body becomes the first tab
      out.push({ op: "tab", tab: MAIN_TAB, title: titleOf(at(cmd.d, 0)) });
      return;
    }
    case "ucp": {
      // d = [tabId or "" for the first tab, [{}, [1, title]]]
      const id = str(at(cmd.d, 0));
      const title = titleOf(at(at(cmd.d, 1), 1));
      if (title !== undefined) out.push({ op: "tab", tab: id ? id : MAIN_TAB, title });
      return;
    }
    default:
      return; // styles, entities, no-ops: no text effect
  }
}

function tabFor(state: ImportState, id: string): TabState {
  return (state.tabs[id] ??= { id, text: "", events: [], eventAuthors: [], styles: [] });
}

/** The index of the newline that ends the paragraph holding `pos`. */
const paragraphEnd = (text: string, pos: number): number => {
  const end = text.indexOf("\n", pos);
  return end < 0 ? text.length : end;
};

/** Keeps paragraph styles on their paragraphs as text is added. A new paragraph split from a styled one keeps its style. */
function stylesAfterInsert(tab: TabState, pos: number, ins: string): void {
  if (!tab.styles.length) return;
  const end = paragraphEnd(tab.text, pos);
  const level = tab.styles.find((s) => s.at === end)?.level;
  for (const s of tab.styles) if (s.at >= pos) s.at += ins.length;
  if (level === undefined) return;
  for (let k = ins.indexOf("\n"); k >= 0; k = ins.indexOf("\n", k + 1)) tab.styles.push({ at: pos + k, level });
  tab.styles.sort((a, b) => a.at - b.at);
}

function stylesAfterDelete(tab: TabState, pos: number, del: number): void {
  if (!tab.styles.length) return;
  tab.styles = tab.styles.filter((s) => s.at < pos || s.at >= pos + del);
  for (const s of tab.styles) if (s.at >= pos + del) s.at -= del;
}

/** Sets the style of each paragraph that the range [from, to] touches (0-based, inclusive). */
function setStyle(tab: TabState, from: number, to: number, level: number): void {
  const ends: number[] = [];
  for (let end = paragraphEnd(tab.text, from); ; end = paragraphEnd(tab.text, end + 1)) {
    ends.push(end);
    if (end >= to || end >= tab.text.length) break;
  }
  tab.styles = tab.styles.filter((s) => !ends.includes(s.at));
  if (level !== 0) for (const at of ends) tab.styles.push({ at, level });
  tab.styles.sort((a, b) => a.at - b.at);
}

/**
 * Applies revisions (in order) to the import state, producing Breadcrumb events per Docs tab.
 * Idempotent for revisions already applied, so overlapping fetches are safe.
 * Labels: small batches are "typed"; larger insertions are "paste-internal" if the text already existed in the Doc,
 * "paste-external" or "ime" if a live signal saw that exact text, and otherwise "block" (origin not recorded).
 */
export function applyChangelog(state: ImportState, entries: readonly ChangelogEntry[], signals: readonly DocsSignal[] = []): ImportState {
  const used = new Set(state.usedSignals);
  for (const entry of entries) {
    const [cmd, t, user, revision] = entry;
    if (revision <= state.lastRevision) continue;
    if (revision !== state.lastRevision + 1) {
      throw new ImportError(`Breadcrumb cannot follow the edit history of this Doc. Revision ${revision} arrived before revision ${state.lastRevision + 1}.`, revision);
    }

    const flat: Flat[] = [];
    flatten(cmd, MAIN_TAB, flat);
    const inserted = flat.map((f) => (f.op === "insert" ? displayText(f.text) : "")).join("");
    const src = classify(state, inserted, t, signals, used);

    let author = state.authors.indexOf(user);
    if (author < 0 && flat.some((f) => f.op === "insert" || f.op === "delete")) author = state.authors.push(user) - 1;

    for (const f of flat) {
      const tab = tabFor(state, f.tab);
      if (f.op === "tab") {
        if (f.title !== undefined) tab.title = f.title;
        continue;
      }
      if (f.op === "style") {
        setStyle(tab, f.from - 1, f.to - 1, f.level);
        continue;
      }
      const last = tab.events[tab.events.length - 1];
      const base = { v: 1 as const, seq: last ? last.seq + 1 : 0, t: Math.max(t, last?.t ?? 0) };
      if (f.op === "insert") {
        const pos = f.index - 1;
        if (pos < 0 || pos > tab.text.length) throw new ImportError(`Breadcrumb cannot follow the edit history of this Doc. Revision ${revision} adds text outside the document.`, revision);
        const ins = displayText(f.text);
        tab.events.push({ ...base, pos, del: 0, ins, src });
        stylesAfterInsert(tab, pos, ins);
        tab.text = tab.text.slice(0, pos) + ins + tab.text.slice(pos);
      } else {
        const pos = f.from - 1;
        const del = f.to - f.from + 1;
        if (pos < 0 || del < 0 || pos + del > tab.text.length) throw new ImportError(`Breadcrumb cannot follow the edit history of this Doc. Revision ${revision} deletes text outside the document.`, revision);
        const removed = tab.text.slice(pos, pos + del);
        if (removed.length >= MIN_COPY_CHARS) {
          state.recentDeletions.push(removed);
          if (state.recentDeletions.length > RECENT_DELETIONS) state.recentDeletions.shift();
        }
        tab.events.push({ ...base, pos, del, ins: "", src: "delete" });
        stylesAfterDelete(tab, pos, del);
        tab.text = tab.text.slice(0, pos) + tab.text.slice(pos + del);
      }
      tab.eventAuthors.push(author);
    }
    state.lastRevision = revision;
  }
  state.usedSignals = [...used];
  return state;
}

function classify(state: ImportState, inserted: string, t: number, signals: readonly DocsSignal[], used: Set<string>): Source {
  if (inserted.length <= TYPED_BATCH_MAX) return "typed";
  if (inserted.length >= MIN_COPY_CHARS) {
    const texts = [...Object.values(state.tabs).map((tab) => tab.text), ...state.recentDeletions];
    if (texts.some((text) => text.includes(inserted))) return "paste-internal";
  }
  const hash = matchHash(inserted);
  const signal = signals.find((s) => !used.has(signalKey(s)) && s.hash === hash && Math.abs(s.t - t) <= SIGNAL_WINDOW_MS);
  if (signal) {
    used.add(signalKey(signal));
    return signal.kind === "ime" ? "ime" : "paste-external";
  }
  return "block";
}

/** Tabs in a stable order: the main tab first, then by first edit. */
export function orderedTabs(state: ImportState): TabState[] {
  return Object.values(state.tabs)
    .filter((tab) => tab.events.length > 0)
    .sort((a, b) => (a.id === MAIN_TAB ? -1 : b.id === MAIN_TAB ? 1 : (a.events[0]?.t ?? 0) - (b.events[0]?.t ?? 0)));
}

/**
 * Upgrades "block" events whose text matches a live signal that was recorded after their revision was imported
 * (the panel can fetch a revision a moment before the content script finishes storing the paste it came from).
 * Only events near an unused signal are checked, so this stays cheap on long histories. Returns how many changed.
 */
export function applyLateSignals(state: ImportState, signals: readonly DocsSignal[]): number {
  const used = new Set(state.usedSignals);
  const pending = signals.filter((s) => !used.has(signalKey(s)));
  if (!pending.length) return 0;
  const earliest = Math.min(...pending.map((s) => s.t)) - SIGNAL_WINDOW_MS;
  let changed = 0;
  for (const tab of Object.values(state.tabs)) {
    for (let i = tab.events.length - 1; i >= 0; i--) {
      const e = tab.events[i]!;
      if (e.t < earliest) break;
      if (e.src !== "block") continue;
      const hash = matchHash(e.ins);
      const signal = pending.find((s) => !used.has(signalKey(s)) && s.hash === hash && Math.abs(s.t - e.t) <= SIGNAL_WINDOW_MS);
      if (!signal) continue;
      used.add(signalKey(signal));
      tab.events[i] = { ...e, src: signal.kind === "ime" ? "ime" : "paste-external" };
      changed++;
    }
  }
  state.usedSignals = [...used];
  return changed;
}
