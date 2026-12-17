import { createContext, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { excerpt, isGone, passageOf, placeOf, Replay, type Analysis, type PasteEntry, type PromptPassage, type SessionView } from "@breadcrumb/analytics";
import type { Annotation } from "@breadcrumb/protocol";
import { formatDateTime, formatDuration, formatNumber, formatTime, formatDay, percent, plural } from "./format";
import { ANNOTATION_KIND_INFO, GROUP_ORDER, groupOf, SOURCE_INFO, SOURCE_ORDER, type SourceGroup, type SourceKey } from "./sources";
import type { AnnotationTarget } from "./AnnotationDialog";
import { DraftGrowth } from "./DraftGrowth";
import { ReplayCard } from "./Replay";
import { WritingDays } from "./WritingDays";
import {
  describeProcess,
  OUTCOME_INFO,
  OUTCOME_ORDER,
  outcomeOf,
  passageMap,
  passageTimes,
  type OutlineEntry,
  placeLine,
  removedLine,
  type Outcome,
} from "./summary";
import { landmarksOf, type Landmark } from "./landmarks";
import { InfoTip, Term, TipHeading, type TipContent } from "./Tooltip";

/** What "writing time" means. One wording, wherever the panel defines it. */
const WRITING_TIME_TIP = "Writing time is the time between edits. Breadcrumb does not count pauses of 2 minutes or more.";

/**
 * A detail section, closed at first: its title and a short count show, and a click opens it. The panel opens with
 * only the summary, the questions, the sources and the chart, so a newcomer sees those first.
 */
function Fold({
  title,
  meta,
  onToggle,
  children,
}: {
  title: string;
  meta?: ReactNode;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  // A heading that holds a button, not a heading inside <summary>: some screen readers flatten a <summary>, and
  // their heading keys then skip these sections (WCAG 1.3.1).
  return (
    <div className={open ? "card fold is-open" : "card fold"}>
      <h3 className="fold-heading">
        <button
          type="button"
          className="fold-summary"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setOpen(!open);
            onToggle?.(!open);
          }}
        >
          <span className="card-title">{title}</span>
          {meta && <span className="fold-meta">{meta}</span>}
          <svg className="fold-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h3>
      <div id={bodyId} className="fold-body" hidden={!open}>
        {children}
      </div>
    </div>
  );
}

/** The line that opens a section: what it shows, and its ⓘ for the details. */
function Lead({ tip, label, children }: { tip?: TipContent; label?: string; children: ReactNode }) {
  return (
    <p className="card-lead">
      {children}
      {tip && (
        <>
          {" "}
          <InfoTip label={label ?? "More about this"} tip={tip} />
        </>
      )}
    </p>
  );
}

interface Props {
  analysis: Analysis | null;
  /** The Doc's titles and headings from its paragraph styles, when known. Without them the map recognizes them by shape. */
  outline?: readonly OutlineEntry[];
  annotations: Annotation[];
  /** Omit to show the panel read-only. */
  onAnnotate?: (target: AnnotationTarget) => void;
  /** The tip beside the title: who can see this view and where its data comes from. */
  about: TipContent;
  /** Shown under the note, before the statistics. */
  children?: ReactNode;
  /** Lets questions and pastes point at their passage in the Doc. Omit where there's no Doc beside the panel. */
  locate?: LocateProps;
  /** The switch that colours the whole Doc by where its text came from. Omit where there's no Doc beside the panel. */
  colourDoc?: ColourDocProps;
  /** How much of the writing Breadcrumb saw on this computer, in words (see describeCoverage). Shown under the summary. */
  coverage?: string | null;
  /** Who wrote a comment, for comments shared in the Doc. Undefined for a comment saved only in this browser. */
  commentAuthor?: (id: string) => string | undefined;
}

const CommentAuthor = createContext<(id: string) => string | undefined>(() => undefined);

/** A passage the panel can point at: its text, and where it sits in the tab's text. */
export interface LocateTarget {
  id: string;
  quote: string;
  from: number;
  to: number;
  total: number;
  /** The colour it points in: "caution" (orange) for a question, "paste" (yellow) for a paste or block, else mint. */
  tone?: "caution" | "paste";
  /**
   * Pieces of the passage to paint each in its own colour, by where the text came from (typed, pasted, …), as the
   * map's bars do. Offsets are within `quote`. Without them the passage is painted in one colour.
   */
  parts?: readonly { from: number; to: number; source: "typed" | "paste-external" | "block" | "annotated" | "other" }[];
  /** Snippets of the whole text with their offsets, so the page can scroll straight to the passage (see landmarks.ts). */
  landmarks?: readonly Landmark[];
}

/** A piece of the text that wasn't typed, for colouring the whole Doc. Offsets are in the tab's text. */
export interface DocColourPart {
  from: number;
  to: number;
  source: "paste-external" | "block" | "annotated" | "other";
}

export interface ColourDocProps {
  on: boolean;
  /** Why the Doc can't be coloured now, if it can't. */
  note: string | null;
  onToggle: (on: boolean) => void;
  /** Called while the switch is on, with the text and its untyped pieces, and again whenever they change. */
  onSources: (text: string, parts: readonly DocColourPart[]) => void;
}

export interface LocateProps {
  onLocate: (target: LocateTarget, element: HTMLElement) => void;
  /** The item whose passage is highlighted now. */
  activeId: string | null;
  /** Why the last item's passage couldn't be shown. */
  note: { id: string; message: string } | null;
}

/**
 * An item that points at its passage in the Doc: the whole item is the button. The small line-and-dot icon is the
 * same mark that joins the item to the passage (the Doc is to the panel's left).
 */
function Locatable({
  target,
  locate,
  className,
  children,
  bare = false,
}: {
  target: LocateTarget | null;
  locate: LocateProps | undefined;
  className: string;
  children: ReactNode;
  /** No line-and-dot icon: for compact rows (the map) whose look already says they can be clicked. */
  bare?: boolean;
}) {
  if (!target || !locate) return <div className={className}>{children}</div>;
  const active = locate.activeId === target.id;
  const note = locate.note?.id === target.id ? locate.note.message : null;
  return (
    <>
      <button
        type="button"
        className={`locate ${target.tone ? `locate-${target.tone} ` : ""}${className}`}
        aria-pressed={active}
        // The line joins the item's row when it has one (a paste), so it meets the row's edge, not the middle of it.
        onClick={(e) => locate.onLocate(target, e.currentTarget.closest<HTMLElement>("[data-locate-row]") ?? e.currentTarget)}
      >
        <span className="locate-text">
          {children}
          <span className="sr-only"> Show in the Doc.</span>
        </span>
        {!bare && (
          <svg className="locate-icon" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
            <path d="M1 5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="13" cy="5" r="2.5" fill="currentColor" />
          </svg>
        )}
      </button>
      {note && <p className="locate-note">{note}</p>}
    </>
  );
}

/**
 * The passages behind a question about many of them at once, so each one can be found in the Doc. Closed at first:
 * a long list would push the other questions down.
 */
function PromptPassages({ id, passages, text, locate }: { id: string; passages: readonly PromptPassage[]; text: string; locate: LocateProps | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* A real button, with a chevron that turns, so it reads as something that opens a list. */}
      <button type="button" className="button button-small passages-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide the passages" : `Show the ${passages.length} passages`}
        <svg className="passages-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ol className="prompt-passages">
          {passages.map((x) => (
            <li key={x.seq}>
              <Locatable
                target={{ id: `q:${id}:${x.seq}`, quote: text.slice(x.from, x.to), from: x.from, to: x.to, total: text.length, tone: "caution" }}
                locate={locate}
                className="prompt-passage"
              >
                <span className="prompt-passage-where">
                  {placeOf(text, x.from, x.to, x.words)} · {plural(x.words, "word")}
                </span>
                <span className="prompt-passage-quote">{quoted(excerpt(text.slice(x.from, x.to), 70))}</span>
              </Locatable>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** The whole paragraphs that [from, to) touches. */
function paragraphsAround(text: string, from: number, to: number): { from: number; to: number } {
  const end = text.indexOf("\n", Math.max(from, to - 1));
  return { from: text.lastIndexOf("\n", from - 1) + 1, to: end < 0 ? text.length : end };
}

const LEDGER_LABEL: Record<PasteEntry["src"], { title: string; short: string; suggested: Annotation["kind"] }> = {
  "paste-external": { title: "Pasted from elsewhere", short: "Pasted", suggested: "quotation" },
  "paste-internal": { title: "Moved within the draft", short: "Moved", suggested: "my-own-notes" },
  block: { title: "Added all at once", short: "All at once", suggested: "my-own-notes" },
};

/** Wraps an excerpt in quotation marks, unless it already starts with one (a pasted quotation, say). */
function quoted(text: string): string {
  return /^[“"‘']/.test(text) ? text : `“${text}”`;
}

/** The card's own tip: what a row is, what each group means, and what a click does. */
function ledgerTip(writer: boolean): TipContent {
  return [
    "Point at a row's label (Pasted, Moved, All at once) to see what it means.",
    "Not changed since: 90% or more is still as it arrived. Changed or deleted since: the writer rewrote or deleted some or all of it later. For these rows, the line under the text says what is in the Doc now.",
    writer
      ? "Click a row to see its text in the Doc. If you wrote this, add a comment to say where the text came from."
      : "Click a row to see its text in the Doc.",
  ];
}

/** What a click does in each group. In the second group, each row says what it shows, or that it has nothing to show. */
const OUTCOME_CLICK: Record<Outcome, string> = {
  unedited: "Click a row to see it in the Doc.",
  changed: "",
};

/** Long histories can have hundreds of entries: show the first few of each group until the list is expanded. */
const OUTCOME_PREVIEW: Record<Outcome, number> = { unedited: 8, changed: 6 };

/** What each kind of row means, on its label in the When column. */
const KIND_TIP: Record<PasteEntry["src"], TipContent> = {
  "paste-external": [
    "Pasted from elsewhere.",
    "Breadcrumb saw this paste happen on this computer while the Doc was open. The text was not in the Doc before.",
    "Only this computer knows about the paste. Breadcrumb on other computers shows this text as “Added all at once”.",
  ],
  "paste-internal": [
    "Moved within the draft.",
    "This text was already in the Doc, or the writer deleted it from the Doc earlier. The writer probably cut and pasted it, or copied it, inside the Doc.",
  ],
  block: [
    "Added all at once.",
    "100 or more characters appeared in a single edit, and Google's edit history does not say how.",
    "It can be a paste, voice typing, Smart Compose, an accepted suggestion, or text written in a different app. Breadcrumb says “pasted” only when it saw the paste happen.",
  ],
};

const KEPT_TIP: TipContent = [
  "How much of this passage is still in the Doc now.",
  "100% means that the writer deleted none of it. A low number means that the writer rewrote or deleted most of it.",
  "0%, in green, means that the writer later deleted or rewrote all of it. Nothing is left to show in the Doc.",
];

function Ledger({
  ledger,
  onAnnotate,
  targetFor,
  locate,
  text,
}: {
  ledger: PasteEntry[];
  onAnnotate?: (seq: number) => void;
  targetFor: (entry: PasteEntry) => LocateTarget | null;
  locate: LocateProps | undefined;
  /** The current text, for what stands where a gone paste was. */
  text: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const multiDay = ledger.length > 1 && formatDay(ledger[0]!.t) !== formatDay(ledger[ledger.length - 1]!.t);
  // Grouped by what the writer did with the text after it arrived: that is what a reader wants to know.
  const groups = OUTCOME_ORDER.map((outcome) => ({ outcome, rows: ledger.filter((e) => outcomeOf(e) === outcome) })).filter(
    (g) => g.rows.length > 0,
  );
  const truncated = groups.some((g) => g.rows.length > OUTCOME_PREVIEW[g.outcome]);

  const row = (e: PasteEntry) => {
    const target = targetFor(e);
    const outcome = outcomeOf(e);
    const isOld = isGone(e);
    const removed = isOld ? removedLine(e) : null;
    const place = isOld ? placeLine(e, text) : null;
    const rowProps =
      target && locate
        ? {
            "data-locate-row": "",
            className: [isOld ? "ledger-gone-row" : "", locate.activeId === target.id ? "is-located" : ""].join(" ").trim() || undefined,
            // A click anywhere in the row (except its other controls) points at the passage. The row's own
            // button stays the control, so keyboards and screen readers use it as before.
            onClick: (ev: React.MouseEvent<HTMLTableRowElement>) => {
              if ((ev.target as Element).closest("button, a, input")) return;
              ev.currentTarget.querySelector<HTMLButtonElement>(".locate")?.click();
            },
          }
        : {};
    return (
      <tr key={e.seq} {...rowProps}>
        {/* When it arrived and how much: the size is what a reader looks for first. */}
        <td>
          {multiDay && <div className="small">{formatDay(e.t)}</div>}
          <span className="nowrap small">{formatTime(e.t)}</span>
          <div className="ledger-words">
            <span className="ledger-words-n">{formatNumber(e.words)}</span> {e.words === 1 ? "word" : "words"}
          </div>
          <div className="muted small nowrap">
            <Term tip={KIND_TIP[e.src]}>{LEDGER_LABEL[e.src].short}</Term>
          </div>
        </td>
        <td>
          {outcome === "unedited" ? (
            // Still as it arrived: the excerpt is what is in the Doc, so it is the button.
            <Locatable target={target} locate={locate} className="excerpt">
              {quoted(e.excerpt)}
            </Locatable>
          ) : (
            // Revised or deleted: the excerpt is how it arrived, which is no longer in the Doc. A line under it says
            // what the Doc has now, and is the button when there is something to show.
            <>
              <div className={isOld ? "excerpt is-gone" : "excerpt is-before"}>{quoted(e.excerpt)}</div>
              <div className="ledger-history small">
                {isOld ? (
                  <>
                    <div>{removed ?? "The writer deleted it later."}</div>
                    {place ? (
                      <Locatable target={target} locate={locate} className="ledger-place">
                        Show what is in its place now: {place}
                      </Locatable>
                    ) : (
                      <div>The writer wrote nothing in its place, so there is nothing to show in the Doc.</div>
                    )}
                  </>
                ) : (
                  <Locatable target={target} locate={locate} className="ledger-place ledger-revised">
                    Show the revised text in the Doc
                  </Locatable>
                )}
              </div>
            </>
          )}
          {e.annotation ? (
            <AnnotationChip annotation={e.annotation} onEdit={onAnnotate && (() => onAnnotate(e.seq))} />
          ) : (
            onAnnotate && (
              <button
                type="button"
                className="link-button"
                onClick={() => onAnnotate(e.seq)}
                aria-label={`Add comment: ${LEDGER_LABEL[e.src].title}, ${formatDateTime(e.t)}`}
              >
                Add comment
              </button>
            )
          )}
        </td>
        {/* Green when none is left: the writer deleted or rewrote all of it. */}
        <td className={isOld ? "num ledger-gone" : "num"}>{percent(e.surviving, e.chars)}</td>
      </tr>
    );
  };

  const heading = (outcome: Outcome, rows: PasteEntry[]) => {
    // A row points only when there is something to point at; say what a click does only when one can.
    const clickable = rows.some((e) => targetFor(e));
    return (
      <tr className={`ledger-group is-${outcome}`}>
        <th scope="colgroup" colSpan={3}>
          <span className="ledger-group-name">
            {OUTCOME_INFO[outcome].name} <span className="ledger-group-count">{rows.length}</span>
          </span>
          <span className="ledger-group-hint">
            {OUTCOME_INFO[outcome].hint}
            {clickable && locate && OUTCOME_CLICK[outcome] && ` ${OUTCOME_CLICK[outcome]}`}
          </span>
        </th>
      </tr>
    );
  };

  return (
    <>
      <Lead tip={ledgerTip(Boolean(onAnnotate))} label="About this list">
        Chunks of text that appeared in a single edit: pasted in, moved from another part of the Doc, or added all at once. Typed text is
        not listed.
      </Lead>
      {ledger.length === 0 ? (
        <p className="muted">None. All of the text was typed in the Doc.</p>
      ) : (
        <>
          <table className="data-table ledger">
            <caption className="sr-only">Text that wasn't typed, grouped by whether the writer changed it afterwards</caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Text</th>
                <th scope="col" className="num">
                  <Term tip={KEPT_TIP}>Still in Doc</Term>
                </th>
              </tr>
            </thead>
            {groups.map(({ outcome, rows }) => (
              <tbody key={outcome}>
                {heading(outcome, rows)}
                {(expanded ? rows : rows.slice(0, OUTCOME_PREVIEW[outcome])).map(row)}
              </tbody>
            ))}
          </table>
          {truncated && (
            <button type="button" className="link-button card-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
              {expanded ? "Show fewer" : `Show all ${ledger.length}`}
            </button>
          )}
        </>
      )}
    </>
  );
}

function sessionSeqs(v: SessionView): [number, number] {
  return [v.events[0]!.seq, v.events[v.events.length - 1]!.seq];
}

function AnnotationChip({ annotation, onEdit }: { annotation: Annotation; onEdit?: (() => void) | undefined }) {
  const author = useContext(CommentAuthor)(annotation.id);
  const text = [author, ANNOTATION_KIND_INFO[annotation.kind].label, annotation.citation, annotation.note].filter(Boolean).join(" · ");
  const content = (
    <>
      {author && <span className="annotation-author">{author}: </span>}
      <span className="annotation-kind">{ANNOTATION_KIND_INFO[annotation.kind].label}</span>
      {annotation.citation && <span> · {annotation.citation}</span>}
      {annotation.note && <span className="annotation-note"> · {annotation.note}</span>}
    </>
  );
  return onEdit ? (
    // The name says what the button does and keeps the visible text (WCAG 2.5.3).
    <button type="button" className="annotation-chip" onClick={onEdit} aria-label={`Open comment: ${text}`}>
      {content}
    </button>
  ) : (
    <span className="annotation-chip">{content}</span>
  );
}

/** The pieces of [from, to) by source group, offsets from `from`, neighbours of the same group joined: the bar's colours, in place. */
function sourceParts(analysis: Analysis, from: number, to: number): NonNullable<LocateTarget["parts"]> {
  const parts: { from: number; to: number; source: SourceGroup }[] = [];
  for (const s of [...analysis.spans].sort((a, b) => a.start - b.start)) {
    const a = Math.max(s.start, from);
    const b = Math.min(s.end, to);
    if (b <= a) continue;
    const source: SourceGroup = s.ann ? "annotated" : groupOf(s.src);
    const last = parts[parts.length - 1];
    if (last && last.source === source && last.to >= a - from) last.to = b - from;
    else parts.push({ from: a - from, to: b - from, source });
  }
  return parts;
}

/** How many sessions show before "Show all". */
const SESSION_PREVIEW = 5;

/** How many rows the map shows before "Show all". */
const MAP_PREVIEW = 24;

/** Row labels for passages that are structure rather than writing. A heading keeps its own words as its label. */
const ROLE_LABEL: Record<string, string> = { title: "Title", contents: "Contents", table: "Table" };

const groupName = (g: SourceGroup) => (g === "other" ? "Other" : SOURCE_INFO[g].label);

/**
 * The Doc section by section (or paragraph by paragraph), most writing time first: one bar per passage, as long as the passage,
 * coloured by where its text came from (as in the sources bar), and the writing time spent on it at the end. Under
 * them, the time spent on text that was later deleted. A click points at the passage in the Doc. (Questions have
 * their own card, so the map leaves them out.)
 */
function SectionMap({
  analysis,
  map,
  locate,
}: {
  analysis: Analysis;
  map: ReturnType<typeof passageMap>;
  locate: LocateProps | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const unit = map.kind === "sections" ? "section" : "paragraph";
  const rows = passageTimes(map, analysis).sort((a, b) => b.ms - a.ms);
  const deleted = analysis.timeSpent.onDeletedMs;
  const longest = Math.max(...map.passages.map((p) => p.words), 1);
  const shown = expanded ? rows : rows.slice(0, MAP_PREVIEW);
  const total = analysis.text.length;
  const hasMinor = map.passages.some((p) => p.role === "title" || p.role === "contents" || p.role === "heading");
  const layout = unit === "section" ? " is-sections" : map.passages.some((p) => p.role) ? " has-words" : "";
  return (
    <>
      <Lead
        label="About this view"
        tip={[
          `The ${unit} with the most writing time comes first. A longer bar is a longer ${unit}. Its colours show where its text came from, as in “Where the text came from”.`,
          ...(hasMinor ? ["A thin bar is the title, a table of contents, or a heading with no text under it."] : []),
          `The time at the end is the writing time spent on that ${unit}. ${WRITING_TIME_TIP}`,
          "Time spent deleting counts for the text just before the deletion. Text that was moved counts where it is now.",
        ]}
      >
        {`Each ${unit} with the writing time spent on it, most time first.`}
        {locate && ` Click a bar to see that ${unit} in the Doc.`}
      </Lead>
      <ol className={`doc-map-rows time-rows${layout}`}>
        {shown.map(({ passage: p, ms }) => {
          const parts = GROUP_ORDER.map((g) => ({ g, chars: p.sources.filter((x) => groupOf(x.key) === g).reduce((n, x) => n + x.chars, 0) })).filter(
            (x) => x.chars > 0,
          );
          const all = parts.reduce((n, x) => n + x.chars, 0);
          const label = ROLE_LABEL[p.role ?? ""] ?? (p.number !== null ? `¶${p.number}` : p.title);
          const spoken = ROLE_LABEL[p.role ?? ""] ?? (p.number !== null ? `Paragraph ${p.number}` : p.title);
          // The title, a table of contents and an empty heading hold little writing: a thin bar, a grey label.
          const minor = p.role === "title" || p.role === "contents" || p.role === "heading";
          return (
            <li key={p.id} className={minor ? "is-minor" : undefined}>
              <Locatable
                target={{ id: p.id, quote: analysis.text.slice(p.from, p.to), from: p.from, to: p.to, total, parts: sourceParts(analysis, p.from, p.to) }}
                locate={locate}
                className="doc-map-row"
                bare
              >
                <span className="doc-map-label" aria-hidden="true">
                  {label}
                </span>
                <span className="doc-map-track" aria-hidden="true">
                  <span className="doc-map-bar" style={{ width: `${Math.max(6, (p.words / longest) * 100)}%` }}>
                    {parts.map((x) => (
                      <span key={x.g} className={`seg-${x.g}`} style={{ flexGrow: x.chars }} />
                    ))}
                  </span>
                </span>
                <span className="time-value" aria-hidden="true">
                  {formatDuration(ms)}
                </span>
                <span className="sr-only">
                  {`${spoken}: ${plural(p.words, "word")}, ${parts.map((x) => `${groupName(x.g)} ${percent(x.chars, all)}`).join(", ")}, ${formatDuration(ms)} of writing time.`}
                </span>
              </Locatable>
            </li>
          );
        })}
      </ol>
      {rows.length > MAP_PREVIEW && (
        <button type="button" className="link-button card-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
      {deleted >= 30_000 && (
        <div className="doc-map-rows time-rows time-deleted">
          <div className="doc-map-row">
            <span className="locate-text">
              <span className="doc-map-label">Deleted text</span>
              <span className="doc-map-track muted small">no longer in the Doc</span>
              <span className="time-value">{formatDuration(deleted)}</span>
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export function ProcessPanel(props: Props) {
  return (
    <CommentAuthor.Provider value={props.commentAuthor ?? noAuthor}>
      <Panel {...props} />
    </CommentAuthor.Provider>
  );
}

const noAuthor = () => undefined;

function Panel({ analysis, outline, annotations, onAnnotate, about, children, locate, colourDoc, coverage }: Props) {
  const [allSessions, setAllSessions] = useState(false);
  // The replay rebuilds the draft from the same sessions the analysis used. Until it's moved, it shows the draft as it is now.
  // Building it replays every edit, which takes a while on a long Doc, so it waits until its section is opened.
  const [replayOpen, setReplayOpen] = useState(false);
  const replay = useMemo(() => (analysis && replayOpen ? new Replay(analysis.views) : null), [analysis?.views, replayOpen]);
  const [replayAt, setReplayAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // The first click that points at a passage needs the text's landmarks: work them out while the panel is idle.
  const text0 = analysis?.text;
  useEffect(() => {
    if (!text0 || !locate || typeof requestIdleCallback !== "function") return;
    const id = requestIdleCallback(() => landmarksOf(text0), { timeout: 5000 });
    return () => cancelIdleCallback(id);
  }, [text0, Boolean(locate)]);
  // While the switch is on, the Doc gets the text and its untyped pieces, and gets them again when they change.
  const colourOn = Boolean(colourDoc?.on && analysis);
  const docParts = useMemo(
    () =>
      colourOn && analysis
        ? (sourceParts(analysis, 0, analysis.text.length).filter((p) => p.source !== "typed") as DocColourPart[])
        : null,
    [colourOn, analysis?.text, analysis?.spans],
  );
  const onSources = colourDoc?.onSources;
  useEffect(() => {
    if (docParts && analysis && onSources) onSources(analysis.text, docParts);
    // onSources is a new function on every render of the extension's panel: following it would resend each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docParts]);
  const heading = (
    <TipHeading as="h2" id="process-title" className="panel-title" tip={about}>
      Summary
    </TipHeading>
  );
  if (!analysis) {
    return (
      <section className="panel" aria-labelledby="process-title">
        {heading}
        {children}
        <p className="muted">No writing yet.</p>
      </section>
    );
  }

  const { pacing, rhythm, composition, ledger, prompts, views, text } = analysis;
  // The same test as Replay's own (every session readable, more than one edit), without building it.
  const replayable = views.every((v) => !v.elided && !v.checkpoint) && views.reduce((n, v) => n + v.events.length, 0) > 1;
  const canReplay = replay !== null && replay.replayable && replay.steps.length > 1;
  const shownAt = canReplay ? Math.min(replayAt ?? replay.length - 1, replay.length - 1) : 0;
  const playhead = canReplay && replayAt !== null ? (shownAt > 0 ? replay.steps[shownAt - 1]!.x : 0) : undefined;
  // Every request to point at a passage carries the text's landmarks, so the page can find its way there.
  const pointer: LocateProps | undefined = locate && {
    ...locate,
    onLocate: (target, element) => locate.onLocate({ ...target, landmarks: landmarksOf(text) }, element),
  };
  const charsOf = (key: SourceKey) =>
    key === "annotated" ? composition.annotated : (composition.bySource[key as Exclude<SourceKey, "annotated">] ?? 0);
  const present = SOURCE_ORDER.map((key) => ({ key, chars: charsOf(key) })).filter((s) => s.chars > 0);
  const groups = GROUP_ORDER.map((key) => {
    const members = present.filter((s) => groupOf(s.key) === key);
    return { key, members, chars: members.reduce((n, m) => n + m.chars, 0) };
  }).filter((g) => g.chars > 0);
  // "Other" with a single member is shown under that member's own name.
  const groupLabel = (g: (typeof groups)[number]) =>
    g.key !== "other" ? SOURCE_INFO[g.key].label : g.members.length === 1 ? SOURCE_INFO[g.members[0]!.key].label : "Other";
  const groupTip = (g: (typeof groups)[number]) =>
    g.key !== "other" || g.members.length === 1
      ? SOURCE_INFO[g.members[0]!.key].hint
      : ["Text that arrived in other ways:", g.members.map((m) => `${SOURCE_INFO[m.key].label} ${percent(m.chars, composition.total)}`).join(", ") + "."];

  const pasteTarget = (seq: number): AnnotationTarget => {
    const entry = ledger.find((e) => e.seq === seq)!;
    const label = LEDGER_LABEL[entry.src];
    return {
      seqs: [seq, seq],
      title: `${label.title}, ${formatDateTime(entry.t)}`,
      detail: quoted(entry.excerpt),
      suggested: label.suggested,
      ...(entry.annotation ? { existing: entry.annotation } : {}),
    };
  };
  const sessions = allSessions ? pacing.sessions : pacing.sessions.slice(0, SESSION_PREVIEW);
  const promptTarget = (p: (typeof prompts)[number]): LocateTarget | null =>
    p.anchor.type === "text"
      ? { id: `q:${p.id}`, quote: p.anchor.quote, from: p.anchor.from, to: p.anchor.to, total: text.length, tone: "caution" }
      : null;
  // A paste's surviving text, from its first to its last remaining character.
  // A paste still in the Doc points at its text, following it through moves, in yellow. A gone one points at the
  // paragraph written in its place, in mint like the rest of the writer's text, or at nothing.
  const ledgerTarget = (e: PasteEntry): LocateTarget | null => {
    if (isGone(e)) {
      if (!e.place) return null;
      const { from, to } = e.place;
      return { id: `g:${e.seq}`, quote: text.slice(from, to), from, to, total: text.length };
    }
    const at = passageOf(analysis.spans, e.seq);
    if (!at) return null;
    // Revised text can be scattered words, too short to find on the page: point at the paragraphs that hold it.
    const { from, to } = outcomeOf(e) === "changed" ? paragraphsAround(text, at.from, at.to) : at;
    return { id: `l:${e.seq}`, quote: text.slice(from, to), from, to, total: text.length, tone: "paste" };
  };

  const map = passageMap(analysis, outline);
  const unit = map.kind === "sections" ? "section" : "paragraph";

  return (
    <section className="panel" aria-labelledby="process-title">
      {heading}
      <p className="summary" data-tour="summary">
        {describeProcess(analysis).join(" ")}
      </p>
      {coverage && <p className="coverage-note">{coverage}</p>}

      {/* What a reader needs first: the questions, where the text came from, and the whole process in one picture. */}
      {/* Always shown, with what Breadcrumb checked for: an empty card reads as checked, not as missing. */}
      <div className="card" data-tour="questions">
        <TipHeading
          className="card-title"
          label="About these questions"
          tip={[
            "Questions say “you” to the writer. A reviewer can ask them. The writer can add a comment to answer one before anyone asks.",
            "Text that the writer has already commented on doesn't raise a question.",
          ]}
        >
          Questions for the writer
        </TipHeading>
        <p className="card-lead">Places where the edit history shows what happened but not why. Only the writer can explain them.</p>
        {prompts.length > 0 ? (
          <ul className="prompt-list">
            {prompts.map((p) => {
              const pasteSeq = p.rule === "large-external-paste" || p.rule === "large-block" ? Number(p.id.split(":")[1]) : null;
              return (
                <li key={p.id} className="prompt">
                  <Locatable target={promptTarget(p)} locate={pointer} className="prompt-text">
                    {p.message}
                  </Locatable>
                  {p.passages && <PromptPassages id={p.id} passages={p.passages} text={text} locate={pointer} />}
                  {pasteSeq !== null && onAnnotate && (
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => onAnnotate(pasteTarget(pasteSeq))}
                      aria-label={`Add comment: ${pasteTarget(pasteSeq).title}`}
                    >
                      Add comment
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="prompt-none">None found.</p>
        )}
        <div className="prompt-checks">
          <p>Breadcrumb checks for:</p>
          <ul>
            {analysis.checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="card" data-tour="sources">
        <h3 className="card-title">Where the text came from</h3>
        <p className="card-lead">How each part of the text got into the Doc: typed letter by letter, or added in larger pieces.</p>
        <div className="composition-bar" aria-hidden="true">
          {groups.map((g) => (
            <span key={g.key} className={`seg-${g.key}`} style={{ flexGrow: g.chars }} />
          ))}
        </div>
        <ul className="composition-list">
          {groups.map((g) => (
            <li key={g.key}>
              <i className={`swatch seg-${g.key}`} aria-hidden="true" />
              <span>
                <Term tip={groupTip(g)}>{groupLabel(g)}</Term>
              </span>
              <span className="num">{percent(g.chars, composition.total)}</span>
            </li>
          ))}
        </ul>
        {colourDoc && (
          <div className="colour-doc">
            <label className="colour-doc-switch">
              <input type="checkbox" role="switch" checked={colourDoc.on} onChange={(e) => colourDoc.onToggle(e.currentTarget.checked)} />
              <span>Colour the whole Doc</span>
            </label>
            <p className="colour-doc-hint">
              Marks each piece of text that wasn't typed in the Doc, in these colours. Typed text stays plain.
            </p>
            {colourDoc.note && <p className="locate-note">{colourDoc.note}</p>}
          </div>
        )}
      </div>

      {/* The overview: the whole writing process in one picture, before the details. */}
      <div className="card">
        <TipHeading
          className="card-title"
          label="About this chart"
          tip={[
            "The line shows the number of words in the draft. Left to right is writing time. Breadcrumb does not count pauses of 2 minutes or more.",
            "Gradual rises indicate typed text. Spikes indicate pasted chunks of text. Dips indicate large deletions.",
            "Each dashed line shows the start of a new session. A date under the chart marks the first session of that day.",
          ]}
        >
          Word count over time
        </TipHeading>
        <DraftGrowth
          analysis={analysis}
          playhead={playhead}
          extra={
            <Term tip="How much the writer revised: the number of characters deleted for each 100 characters added.">
              {plural(Math.round(rhythm.deletionRatio * 100), "character")} deleted per 100 added
            </Term>
          }
        />
      </div>

      {children}

      {/* The details, closed until asked for. */}
      <h3 className="fold-group">More detail</h3>

      {map.passages.length >= 2 && (
        <Fold title={`${unit === "section" ? "Section" : "Paragraph"} by ${unit}`} meta={plural(map.passages.length, unit)}>
          <SectionMap analysis={analysis} map={map} locate={pointer} />
        </Fold>
      )}

      {replayable && (
        <Fold
          title="Replay"
          meta="Watch the draft being written"
          // Closed, the replay stops, and the chart drops its line for the replayed moment.
          onToggle={(open) => {
            setReplayOpen(open);
            if (!open) {
              setPlaying(false);
              setReplayAt(null);
            }
          }}
        >
          {canReplay && (
          <ReplayCard
            replay={replay}
            at={shownAt}
            onSeek={setReplayAt}
            playing={playing}
            onPlaying={setPlaying}
            sessionStart={(i) => views[i]?.start ?? 0}
            sessionCount={views.length}
          />
          )}
        </Fold>
      )}

      <Fold title="Text that wasn't typed" meta={ledger.length ? plural(ledger.length, "chunk") : "None"}>
        <Ledger ledger={ledger} onAnnotate={onAnnotate && ((seq) => onAnnotate(pasteTarget(seq)))} targetFor={ledgerTarget} locate={pointer} text={text} />
      </Fold>

      <Fold title="Sessions" meta={`${plural(pacing.sessions.length, "session")} · ${formatDuration(pacing.totalActiveMs)} of writing`}>
        <Lead>A session is one sitting. A break of 10 minutes or more starts a new session.</Lead>
        <WritingDays sessions={pacing.sessions} />
        <ol className="session-list">
          {sessions.map((s) => {
            const view = views[s.index]!;
            const seqs = sessionSeqs(view);
            const existing = annotations.find((a) => a.seqs[0] === seqs[0] && a.seqs[1] === seqs[1]);
            const target: AnnotationTarget = {
              seqs,
              title: `Session ${s.index + 1}`,
              detail: `${formatDateTime(s.start)}, ${formatDuration(s.activeMs ?? 0)} of writing`,
              suggested: "assistive-tool",
              ...(existing ? { existing } : {}),
            };
            return (
              <li key={s.index} className="session">
                <div className="session-head">
                  <span className="session-name">Session {s.index + 1}</span>
                  <span className="muted small">{formatDay(s.start)}</span>
                </div>
                <div className="session-meta">
                  <span>
                    {formatTime(s.start)}–{formatTime(s.end)}
                  </span>
                  <span>{formatDuration(s.activeMs ?? 0)} of writing</span>
                  <span>
                    {plural(s.added, "character")} added, {formatNumber(s.deleted)} deleted
                  </span>
                </div>
                {existing ? (
                  <AnnotationChip annotation={existing} onEdit={onAnnotate && (() => onAnnotate(target))} />
                ) : (
                  onAnnotate && (
                    <button type="button" className="link-button" onClick={() => onAnnotate(target)} aria-label={`Add comment for session ${s.index + 1}`}>
                      Add comment
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ol>
        {pacing.sessions.length > SESSION_PREVIEW && (
          <button type="button" className="link-button card-more" onClick={() => setAllSessions((v) => !v)} aria-expanded={allSessions}>
            {allSessions ? "Show fewer" : `Show all ${pacing.sessions.length}`}
          </button>
        )}
      </Fold>
    </section>
  );
}
