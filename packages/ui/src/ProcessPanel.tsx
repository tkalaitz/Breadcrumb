import { useState, type ReactNode } from "react";
import type { Analysis, PasteEntry, SessionView } from "@breadcrumb/analytics";
import type { Annotation } from "@breadcrumb/protocol";
import { countWords } from "@breadcrumb/analytics";
import { formatDateTime, formatDuration, formatNumber, formatTime, formatDay, percent, plural } from "./format";
import { ANNOTATION_KIND_INFO, SOURCE_INFO, SOURCE_ORDER, type SourceKey } from "./sources";
import type { AnnotationTarget } from "./AnnotationDialog";
import { Heatmap } from "./Heatmap";

export type Perspective = "writer" | "reviewer";

interface Props {
  analysis: Analysis | null;
  annotations: Annotation[];
  /** Omit to show the panel read-only, for example to a reviewer. */
  onAnnotate?: (target: AnnotationTarget) => void;
  /** Whose eyes: the writer's own process, or someone reviewing it. Changes wording, never the data. */
  perspective?: Perspective;
  /** Replaces the default note under the title (who can see this, where it comes from). */
  note?: ReactNode;
  /** Shown under the note, before the statistics. */
  children?: ReactNode;
}

const LEDGER_LABEL: Record<PasteEntry["src"], { title: string; short: string; suggested: Annotation["kind"] }> = {
  "paste-external": { title: "Pasted from elsewhere", short: "From elsewhere", suggested: "quotation" },
  "paste-internal": { title: "Moved within draft", short: "Moved", suggested: "my-own-notes" },
  block: { title: "Added in one block", short: "One block", suggested: "my-own-notes" },
};

/** Long imported histories can have hundreds of entries; show the first few and let the writer expand. */
const LEDGER_PREVIEW = 8;

function Ledger({ ledger, onAnnotate }: { ledger: PasteEntry[]; onAnnotate?: (seq: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  const hasBlocks = ledger.some((e) => e.src === "block");
  const multiDay = ledger.length > 1 && formatDay(ledger[0]!.t) !== formatDay(ledger[ledger.length - 1]!.t);
  const shown = expanded ? ledger : ledger.slice(0, LEDGER_PREVIEW);
  return (
    <div className="panel-section">
      <h3>{hasBlocks ? "Pastes and large additions" : "Pastes"}</h3>
      {ledger.length === 0 ? (
        <p className="muted small">Nothing pasted yet.</p>
      ) : (
        <>
          {hasBlocks && (
            <p className="muted small">“One block” means several words arrived at once and the history doesn't say how. It isn't a paste unless one was seen.</p>
          )}
          <table className="data-table ledger">
            <caption className="sr-only">Pastes and large additions to this draft</caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What</th>
                <th scope="col">In draft</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.seq}>
                  <td>
                    {multiDay && <div className="small">{formatDay(e.t)}</div>}
                    {formatTime(e.t)}
                    <div className="muted small">{LEDGER_LABEL[e.src].short}</div>
                  </td>
                  <td>
                    <div className="excerpt">“{e.excerpt}”</div>
                    <div className="muted small">{plural(e.words, "word")}</div>
                    {e.annotation ? (
                      <AnnotationChip annotation={e.annotation} onEdit={onAnnotate && (() => onAnnotate(e.seq))} />
                    ) : (
                      onAnnotate && (
                        <button type="button" className="link-button" onClick={() => onAnnotate(e.seq)}>
                          Add context
                        </button>
                      )
                    )}
                  </td>
                  <td className="num">{percent(e.surviving, e.chars)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ledger.length > LEDGER_PREVIEW && (
            <button type="button" className="link-button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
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
  const content = (
    <>
      <span className="annotation-kind">{ANNOTATION_KIND_INFO[annotation.kind].label}</span>
      {annotation.citation && <span> · {annotation.citation}</span>}
      {annotation.note && <span className="annotation-note"> · {annotation.note}</span>}
    </>
  );
  return onEdit ? (
    <button type="button" className="annotation-chip" onClick={onEdit}>
      {content}
    </button>
  ) : (
    <span className="annotation-chip">{content}</span>
  );
}

export function ProcessPanel({ analysis, annotations, onAnnotate, perspective = "writer", note, children }: Props) {
  const reviewer = perspective === "reviewer";
  const title = reviewer ? "Writing process" : "Your process";
  const header = (
    <>
      <h2 id="process-title" className="panel-title">
        {title}
      </h2>
      {note ?? <PrivacyNote />}
      {children}
    </>
  );
  if (!analysis) {
    return (
      <section className="panel" aria-labelledby="process-title">
        {header}
        <p className="muted">
          {reviewer ? "There's no writing in this Doc yet." : "Start writing. Your sessions, revisions and sources will show up here as you go."}
        </p>
      </section>
    );
  }

  const { pacing, rhythm, composition, ledger, prompts, views, text } = analysis;
  const words = countWords(text);
  const sources = SOURCE_ORDER.map((key) => ({
    key,
    chars: key === "annotated" ? composition.annotated : (composition.bySource[key as Exclude<SourceKey, "annotated">] ?? 0),
  })).filter((s) => s.chars > 0);

  const pasteTarget = (seq: number): AnnotationTarget => {
    const entry = ledger.find((e) => e.seq === seq)!;
    const label = LEDGER_LABEL[entry.src];
    return {
      seqs: [seq, seq],
      title: `${label.title}, ${formatDateTime(entry.t)}`,
      detail: `“${entry.excerpt}”`,
      suggested: label.suggested,
      ...(entry.annotation ? { existing: entry.annotation } : {}),
    };
  };

  return (
    <section className="panel" aria-labelledby="process-title">
      {header}

      <dl className="stats">
        <div>
          <dt>Words</dt>
          <dd>{formatNumber(words)}</dd>
        </div>
        <div>
          <dt>Sessions</dt>
          <dd>{views.length}</dd>
        </div>
        <div>
          <dt>Active time</dt>
          <dd>{formatDuration(pacing.totalActiveMs)}</dd>
        </div>
        <div>
          <dt>Revision</dt>
          <dd title="Characters deleted for every 100 added">
            {Math.round(rhythm.deletionRatio * 100)}
            <span className="unit"> cut per 100 added</span>
          </dd>
        </div>
      </dl>

      {prompts.length > 0 && (
        <div className="panel-section">
          <h3>{reviewer ? "Questions to ask the writer" : "Questions a reader might ask"}</h3>
          <p className="muted small">
            {reviewer
              ? "These aren't findings. They're places where asking the writer is worth more than guessing."
              : "These aren't problems. They're places where a sentence of context helps your reader."}
          </p>
          <ul className="prompt-list">
            {prompts.map((p) => {
              const pasteSeq = p.rule === "large-external-paste" || p.rule === "large-block" ? Number(p.id.split(":")[1]) : null;
              return (
                <li key={p.id} className="prompt">
                  <p>{p.message}</p>
                  {pasteSeq !== null && onAnnotate && (
                    <button type="button" className="button button-small" onClick={() => onAnnotate(pasteTarget(pasteSeq))}>
                      Add context
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="panel-section">
        <h3>Where the text came from</h3>
        <div className="composition-bar" aria-hidden="true">
          {sources.map((s) => (
            <span key={s.key} className={`bar-${s.key}`} style={{ flexGrow: s.chars }} />
          ))}
        </div>
        <ul className="composition-list">
          {sources.map((s) => (
            <li key={s.key} title={SOURCE_INFO[s.key].hint}>
              <i className={`swatch bar-${s.key}`} aria-hidden="true" />
              <span>{SOURCE_INFO[s.key].label}</span>
              <span className="num">{percent(s.chars, composition.total)}</span>
            </li>
          ))}
        </ul>
      </div>

      <Ledger ledger={ledger} onAnnotate={onAnnotate && ((seq) => onAnnotate(pasteTarget(seq)))} />

      <div className="panel-section">
        <h3>Sessions</h3>
        <ol className="session-list">
          {pacing.sessions.map((s) => {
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
                  <strong>Session {s.index + 1}</strong>
                  <span className="muted">{formatDay(s.start)}</span>
                </div>
                <div className="session-meta">
                  <span>
                    {formatTime(s.start)}–{formatTime(s.end)}
                  </span>
                  <span>{formatDuration(s.activeMs ?? 0)} active</span>
                  <span className="delta">
                    <span className="added">+{formatNumber(s.added)}</span> <span className="deleted">−{formatNumber(s.deleted)}</span>
                  </span>
                </div>
                {existing ? (
                  <AnnotationChip annotation={existing} onEdit={onAnnotate && (() => onAnnotate(target))} />
                ) : (
                  onAnnotate && (
                    <button type="button" className="link-button" onClick={() => onAnnotate(target)}>
                      Add context for this session
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="panel-section">
        <h3>Revision map</h3>
        <p className="muted small">
          {reviewer
            ? "Each mark is an edit. Left to right is writing time. Top to bottom is the draft from start to end. Marks that return to higher rows later show the writer going back to revise."
            : "Each mark is an edit. Left to right is your writing time. Top to bottom is your draft from start to end. Marks that return to higher rows later mean you went back and revised."}
        </p>
        <Heatmap data={analysis.heatmap} />
      </div>
    </section>
  );
}

function PrivacyNote() {
  return (
    <p className="privacy-note">
      Only you can see this while you draft. Everything stays in this browser. If you submit, your reader sees these same views and
      nothing more.
    </p>
  );
}
