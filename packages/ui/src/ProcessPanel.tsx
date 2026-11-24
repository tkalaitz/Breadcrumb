import { useState, type ReactNode } from "react";
import type { Analysis, PasteEntry, SessionView } from "@breadcrumb/analytics";
import type { Annotation } from "@breadcrumb/protocol";
import { formatDateTime, formatDuration, formatNumber, formatTime, formatDay, percent, plural } from "./format";
import { ANNOTATION_KIND_INFO, GROUP_ORDER, groupOf, SOURCE_INFO, SOURCE_ORDER, type SourceKey } from "./sources";
import type { AnnotationTarget } from "./AnnotationDialog";
import { DraftGrowth } from "./DraftGrowth";
import { WritingDays } from "./WritingDays";
import { describeProcess, passageLine, passageMap, passageTrait, type Passage } from "./summary";
import { Term, TipHeading, type TipContent } from "./Tooltip";

export type Perspective = "writer" | "reviewer";

interface Props {
  analysis: Analysis | null;
  annotations: Annotation[];
  /** Omit to show the panel read-only, for example to a reviewer. */
  onAnnotate?: (target: AnnotationTarget) => void;
  /** Whose eyes: the writer's own process, or someone reviewing it. Changes wording, never the data. */
  perspective?: Perspective;
  /** The tip beside the title: who can see this view and where its data comes from. */
  about: TipContent;
  /** A short status at the end of the title row, for example where the data came from. */
  badge?: ReactNode;
  /** Shown under the note, before the statistics. */
  children?: ReactNode;
  /** Lets questions and pastes point at their passage in the Doc. Omit where there's no Doc beside the panel. */
  locate?: LocateProps;
}

/** A passage the panel can point at: its text, and where it sits in the tab's text. */
export interface LocateTarget {
  id: string;
  quote: string;
  from: number;
  to: number;
  total: number;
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
function Locatable({ target, locate, className, children }: { target: LocateTarget | null; locate: LocateProps | undefined; className: string; children: ReactNode }) {
  if (!target || !locate) return <div className={className}>{children}</div>;
  const active = locate.activeId === target.id;
  const note = locate.note?.id === target.id ? locate.note.message : null;
  return (
    <>
      <button
        type="button"
        className={`locate ${className}`}
        aria-pressed={active}
        // The line joins the item's row when it has one (a paste), so it meets the row's edge, not the middle of it.
        onClick={(e) => locate.onLocate(target, e.currentTarget.closest<HTMLElement>("[data-locate-row]") ?? e.currentTarget)}
      >
        <span className="locate-text">
          {children}
          <span className="sr-only"> Show in the Doc.</span>
        </span>
        <svg className="locate-icon" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
          <path d="M1 5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="13" cy="5" r="2.5" fill="currentColor" />
        </svg>
      </button>
      {note && <p className="locate-note">{note}</p>}
    </>
  );
}

const LEDGER_LABEL: Record<PasteEntry["src"], { title: string; short: string; suggested: Annotation["kind"] }> = {
  "paste-external": { title: "Pasted from elsewhere", short: "From elsewhere", suggested: "quotation" },
  "paste-internal": { title: "Moved within draft", short: "Moved", suggested: "my-own-notes" },
  block: { title: "Added in one block", short: "One block", suggested: "my-own-notes" },
};

/** Wraps an excerpt in quotation marks, unless it already starts with one (a pasted quotation, say). */
function quoted(text: string): string {
  return /^[“"‘']/.test(text) ? text : `“${text}”`;
}

const BLOCK_TIP = [
  "“One block” means that several words arrived at one time, and the edit history does not show how.",
  "Breadcrumb uses the word “paste” only when it recorded a paste.",
];

/** Long imported histories can have hundreds of entries; show the first few and let the writer expand. */
const LEDGER_PREVIEW = 8;

function Ledger({
  ledger,
  onAnnotate,
  targetFor,
  locate,
}: {
  ledger: PasteEntry[];
  onAnnotate?: (seq: number) => void;
  targetFor: (seq: number) => LocateTarget | null;
  locate: LocateProps | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasBlocks = ledger.some((e) => e.src === "block");
  const multiDay = ledger.length > 1 && formatDay(ledger[0]!.t) !== formatDay(ledger[ledger.length - 1]!.t);
  const shown = expanded ? ledger : ledger.slice(0, LEDGER_PREVIEW);
  return (
    <div className="card">
      <TipHeading className="card-title" tip={hasBlocks ? BLOCK_TIP : null} label="About one block">
        {hasBlocks ? "Pastes and large additions" : "Pastes"}
      </TipHeading>
      {ledger.length === 0 ? (
        <p className="muted">Nothing pasted yet.</p>
      ) : (
        <>
          <table className="data-table ledger">
            <caption className="sr-only">Pastes and large additions to this draft</caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What</th>
                <th scope="col">
                  <Term tip="The percentage of this text that is still in the draft.">Kept</Term>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const target = targetFor(e.seq);
                const rowProps = target && locate
                  ? {
                      "data-locate-row": "",
                      className: locate.activeId === target.id ? "is-located" : undefined,
                      // A click anywhere in the row (except its other controls) points at the passage. The excerpt
                      // stays the button, so keyboards and screen readers use it as before.
                      onClick: (ev: React.MouseEvent<HTMLTableRowElement>) => {
                        if ((ev.target as Element).closest("button, a, input")) return;
                        ev.currentTarget.querySelector<HTMLButtonElement>(".locate")?.click();
                      },
                    }
                  : {};
                return (
                <tr key={e.seq} {...rowProps}>
                  <td>
                    {multiDay && <div className="small">{formatDay(e.t)}</div>}
                    <span className="nowrap">{formatTime(e.t)}</span>
                    <div className="muted small">{LEDGER_LABEL[e.src].short}</div>
                  </td>
                  <td>
                    <Locatable target={targetFor(e.seq)} locate={locate} className="excerpt">
                      {quoted(e.excerpt)}
                    </Locatable>
                    <div className="muted small">{plural(e.words, "word")}</div>
                    {e.annotation ? (
                      <AnnotationChip annotation={e.annotation} onEdit={onAnnotate && (() => onAnnotate(e.seq))} />
                    ) : (
                      onAnnotate && (
                        <button type="button" className="link-button" onClick={() => onAnnotate(e.seq)}>
                          Add comment
                        </button>
                      )
                    )}
                  </td>
                  <td className="num">{percent(e.surviving, e.chars)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
          {ledger.length > LEDGER_PREVIEW && (
            <button type="button" className="link-button card-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
              {expanded ? "Show fewer" : `Show all ${ledger.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function sessionSeqs(v: SessionView): [number, number] {
  return [v.events[0]!.seq, v.events[v.events.length - 1]!.seq];
}

function AnnotationChip({ annotation, onEdit }: { annotation: Annotation; onEdit?: (() => void) | undefined }) {
  const text = [ANNOTATION_KIND_INFO[annotation.kind].label, annotation.citation, annotation.note].filter(Boolean).join(" · ");
  const content = (
    <>
      <span className="annotation-kind">{ANNOTATION_KIND_INFO[annotation.kind].label}</span>
      {annotation.citation && <span> · {annotation.citation}</span>}
      {annotation.note && <span className="annotation-note"> · {annotation.note}</span>}
    </>
  );
  return onEdit ? (
    // The name says what the button does and keeps the visible text (WCAG 2.5.3).
    <button type="button" className="annotation-chip" onClick={onEdit} aria-label={`Edit comment: ${text}`}>
      {content}
    </button>
  ) : (
    <span className="annotation-chip">{content}</span>
  );
}

/** How many sessions show before "Show all". */
const SESSION_PREVIEW = 5;

/** The passage's main source at the end of its row: a dot in the Text sources colour, its name, and its share if under 95%. */
function Trait({ passage }: { passage: Passage }) {
  const trait = passageTrait(passage);
  if (!trait) return null;
  return (
    <span className="passage-trait">
      <i className={`swatch seg-${trait.group}`} aria-hidden="true" />
      {trait.label}
      {trait.share < 0.95 && <span className="passage-share">{Math.round(trait.share * 100)}%</span>}
    </span>
  );
}

/** How many passages show before "Show all". */
const PASSAGE_PREVIEW = 8;

/**
 * The text, paragraph by paragraph (or section by section): where each part came from, when it was written, and any
 * open question. Each row points at its passage in the Doc.
 */
function PassageCard({ analysis, locate }: { analysis: Analysis; locate: LocateProps | undefined }) {
  const [expanded, setExpanded] = useState(false);
  const map = passageMap(analysis);
  if (map.passages.length < 2) return null;
  const sections = map.kind === "sections";
  const shown = expanded ? map.passages : map.passages.slice(0, PASSAGE_PREVIEW);
  const total = analysis.text.length;
  return (
    <div className="card" data-tour="paragraphs">
      <TipHeading
        className="card-title"
        label={sections ? "About sections" : "About paragraphs"}
        tip={[
          sections
            ? "The text by section: each heading and the paragraphs under it."
            : "The text by paragraph.",
          "The tag on each row names where most of its text came from, with its share when that is under 95%.",
          "The line under it says when the text was written.",
        ]}
        end={plural(map.passages.length, sections ? "section" : "paragraph")}
      >
        {sections ? "Sections" : "Paragraphs"}
      </TipHeading>
      <ol className="passage-list">
        {shown.map((p) => (
          <li key={p.id} className="passage">
            <Locatable
              target={{ id: p.id, quote: analysis.text.slice(p.from, p.to), from: p.from, to: p.to, total }}
              locate={locate}
              className="passage-item"
            >
              <span className="passage-head">
                {p.number !== null && <span className="passage-number">¶{p.number}</span>}
                <span className="passage-title">{p.title}</span>
                <Trait passage={p} />
              </span>
              <span className="passage-line">{passageLine(p)}</span>
            </Locatable>
          </li>
        ))}
      </ol>
      {map.passages.length > PASSAGE_PREVIEW && (
        <button type="button" className="link-button card-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? "Show fewer" : `Show all ${map.passages.length}`}
        </button>
      )}
    </div>
  );
}

export function ProcessPanel({ analysis, annotations, onAnnotate, perspective = "writer", about, badge, children, locate }: Props) {
  const reviewer = perspective === "reviewer";
  const [allSessions, setAllSessions] = useState(false);
  const heading = (
    <TipHeading as="h2" id="process-title" className="panel-title" tip={about} end={badge}>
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
    p.anchor.type === "text" ? { id: `q:${p.id}`, quote: p.anchor.quote, from: p.anchor.from, to: p.anchor.to, total: text.length } : null;
  // A paste's surviving text, from its first to its last remaining character.
  const ledgerTarget = (seq: number): LocateTarget | null => {
    const pieces = analysis.spans.filter((s) => s.seq === seq);
    if (!pieces.length) return null;
    const from = Math.min(...pieces.map((s) => s.start));
    const to = Math.max(...pieces.map((s) => s.end));
    return { id: `l:${seq}`, quote: text.slice(from, to), from, to, total: text.length };
  };

  return (
    <section className="panel" aria-labelledby="process-title">
      {heading}
      <p className="summary" data-tour="summary">
        {describeProcess(analysis).join(" ")}
      </p>
      {children}

      {prompts.length > 0 && (
        <div className="card" data-tour="questions">
          <TipHeading
            className="card-title"
            label="About these questions"
            tip={
              reviewer
                ? ["These questions are not findings.", "At these places, it is better to ask the writer than to guess."]
                : ["These questions are not problems.", "At these places, a short comment helps your reviewer."]
            }
          >
            {reviewer ? "Questions to ask the writer" : "Questions a reviewer might ask"}
          </TipHeading>
          <ul className="prompt-list">
            {prompts.map((p) => {
              const pasteSeq = p.rule === "large-external-paste" || p.rule === "large-block" ? Number(p.id.split(":")[1]) : null;
              return (
                <li key={p.id} className="prompt">
                  <Locatable target={promptTarget(p)} locate={locate} className="prompt-text">
                    {p.message}
                  </Locatable>
                  {pasteSeq !== null && onAnnotate && (
                    <button type="button" className="button button-small" onClick={() => onAnnotate(pasteTarget(pasteSeq))}>
                      Add comment
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <PassageCard analysis={analysis} locate={locate} />

      <div className="card" data-tour="sources">
        <h3 className="card-title">Text sources</h3>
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
      </div>

      <Ledger ledger={ledger} onAnnotate={onAnnotate && ((seq) => onAnnotate(pasteTarget(seq)))} targetFor={ledgerTarget} locate={locate} />

      <div className="card">
        <TipHeading
          className="card-title"
          tip="A new session starts after a break of 10 minutes or more."
          end={
            <Term tip={["The time spent writing.", "Breadcrumb does not count pauses of 2 minutes or more."]}>
              {formatDuration(pacing.totalActiveMs)} active
            </Term>
          }
        >
          Sessions
        </TipHeading>
        <WritingDays sessions={pacing.sessions} />
        <ol className="session-list">
          {sessions.map((s) => {
            const view = views[s.index]!;
            const seqs = sessionSeqs(view);
            const existing = annotations.find((a) => a.seqs[0] === seqs[0] && a.seqs[1] === seqs[1]);
            const target: AnnotationTarget = {
              seqs,
              title: `Session ${s.index + 1}`,
              detail: `${formatDateTime(s.start)}, ${formatDuration(s.activeMs ?? 0)} active`,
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
                  <span>{formatDuration(s.activeMs ?? 0)} active</span>
                  <span>
                    +{formatNumber(s.added)} −{formatNumber(s.deleted)}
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
      </div>

      <div className="card">
        <TipHeading
          className="card-title"
          label="About how the draft grew"
          tip={[
            "The line is the length of the draft, in words, as the writing went on. Left to right is active writing time.",
            "A steady climb is typing. A cliff is text that arrived at one time. A dip is text that was cut.",
          ]}
          end={<Term tip="The number of characters deleted for each 100 characters added.">{Math.round(rhythm.deletionRatio * 100)} deleted per 100 added</Term>}
        >
          How the draft grew
        </TipHeading>
        <DraftGrowth analysis={analysis} reviewer={reviewer} />
      </div>
    </section>
  );
}
