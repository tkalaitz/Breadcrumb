import type { Analysis, PasteEntry } from "@breadcrumb/analytics";
import type { Annotation } from "@breadcrumb/protocol";
import { isGone, placeOf } from "@breadcrumb/analytics";
import {
  ANNOTATION_KIND_INFO,
  describeProcess,
  DraftGrowth,
  formatDateTime,
  formatDay,
  formatDuration,
  formatNumber,
  formatTime,
  GROUP_ORDER,
  groupOf,
  Logo,
  passageLine,
  passageMap,
  passageTimes,
  type OutlineEntry,
  OUTCOME_INFO,
  OUTCOME_ORDER,
  outcomeOf,
  passageTrait,
  percent,
  placeLine,
  removedLine,
  plural,
  SOURCE_INFO,
  SOURCE_ORDER,
  sourceParagraphs,
  WritingDays,
  describeCoverage,
  type SourceKey,
} from "@breadcrumb/ui";

const listFormat = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

export interface ReportData {
  title: string;
  /** The Docs tab's title, when the Doc has more than one. */
  tabTitle: string | null;
  /** Revisions read from Google Docs. */
  revisions: number;
  analysis: Analysis;
  /** The Doc's titles and headings, from its paragraph styles. */
  outline: readonly OutlineEntry[];
  /** Accounts that edited this tab, largest share first, when more than one did. */
  contributors: { label: string; share: number }[];
  /** Pastes Breadcrumb recorded on this computer (writer's view only). */
  livePastes: number;
  /** How many of the writing sessions Breadcrumb was running for on the computer that made the report (see coverageOf). */
  seenHere: { seen: number; partly: number } | null;
  /** Every comment on this tab: the Doc's Google Docs comments that Breadcrumb wrote, then those only in this browser. */
  comments: ReportComment[];
  /** When the Doc's comments were last read from Google Docs, if they were. */
  commentsReadAt: number | null;
  generatedAt: number;
}

export interface ReportComment {
  id: string;
  /** Who wrote it, as Google shows the name. Null for a comment saved only in this browser. */
  author: string | null;
  createdAt: number | null;
  /** What it is about, in words: a paste, a session, a passage. */
  about: string;
  kind: Annotation["kind"];
  citation?: string;
  note?: string;
  resolved: boolean;
  replies: { author: string; text: string; createdAt: number }[];
}

const LEDGER_KIND: Record<PasteEntry["src"], string> = {
  "paste-external": "Pasted from elsewhere",
  "paste-internal": "Moved within the draft",
  block: "Added all at once",
};

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const share = (s: number) => (s < 0.01 ? "under 1%" : `${Math.round(s * 100)}%`);

/**
 * The whole process on paper: the summary and its figures, the questions, who wrote it, where the text came from,
 * every paragraph, paste and session, the two charts, and how to read it all. Facts and questions, never a verdict.
 */
export function Report({ data }: { data: ReportData }) {
  const { analysis: a } = data;
  const { pacing, rhythm, composition, ledger, prompts, text } = a;
  const summary = describeProcess(a);
  const coverage = data.seenHere ? describeCoverage({ sessions: pacing.sessions.length, ...data.seenHere }) : null;
  const map = passageMap(a, data.outline);
  const sections = map.kind === "sections";
  const times = new Map(passageTimes(map, a).map((r) => [r.passage.id, r.ms]));
  const total = composition.total;

  const sources = SOURCE_ORDER.map((key) => ({
    key,
    chars: key === "annotated" ? composition.annotated : (composition.bySource[key as Exclude<SourceKey, "annotated">] ?? 0),
  })).filter((s) => s.chars > 0);
  const groups = GROUP_ORDER.map((key) => ({ key, chars: sources.filter((s) => groupOf(s.key) === key).reduce((n, s) => n + s.chars, 0) })).filter(
    (g) => g.chars > 0,
  );

  return (
    <article className="report-page">
      <header className="report-head">
        <Logo height={20} />
        <span>Writing process report</span>
      </header>

      <section className="report-title">
        <h1>{data.title || "Untitled document"}</h1>
        <p className="report-meta">
          {data.tabTitle && <>Docs tab: {data.tabTitle} · </>}
          Prepared {formatDateTime(data.generatedAt)}
          <br />
          From the Doc's edit history in Google Docs: {plural(data.revisions, "edit")}.
        </p>
      </section>

      <section>
        <h2>Summary</h2>
        <p className="report-summary">{summary.join(" ")}</p>
        {coverage && <p className="report-coverage">{coverage.replace("this computer", "the computer that made this report")}</p>}
        <dl className="report-figures">
          <div>
            <dt>Words</dt>
            <dd>{formatNumber(a.text.trim() ? a.text.trim().split(/\s+/).length : 0)}</dd>
          </div>
          <div>
            <dt>Sessions</dt>
            <dd>{pacing.sessions.length}</dd>
          </div>
          <div>
            <dt>Days with writing</dt>
            <dd>{pacing.days.length}</dd>
          </div>
          <div>
            <dt>Writing time</dt>
            <dd>{formatDuration(pacing.totalActiveMs)}</dd>
          </div>
          <div>
            <dt>Revision</dt>
            <dd>
              {Math.round(rhythm.deletionRatio * 100)} <span>characters deleted per 100 added</span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="report-keep">
        <h2>Word count over time</h2>
        <DraftGrowth analysis={a} />
      </section>

      <section>
        <h2>Questions for the writer</h2>
        {prompts.length ? (
          <ol className="report-questions">
            {prompts.map((p) => (
              <li key={p.id}>
                <span className="report-where">
                  {p.anchor.type === "text" ? placeOf(text, p.anchor.from, p.anchor.to) : "The whole Doc"}
                </span>
                {p.message}
                {p.passages && (
                  <span className="report-passages">
                    {" "}
                    The passages: {listFormat.format(p.passages.map((x) => `${lower(placeOf(text, x.from, x.to, x.words))} (${plural(x.words, "word")})`))}.
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p>None found.</p>
        )}
        <p className="report-note">Breadcrumb checks for: {a.checks.map((c) => (/^[A-Z][A-Z]/.test(c) ? c : c.charAt(0).toLowerCase() + c.slice(1))).join("; ")}.</p>
        <p className="report-note">
          Each question marks a place where the edit history shows what happened, but not why. For example, a long paste or a large
          chunk of text added all at once. Only the writer can explain them.
        </p>
      </section>

      {data.contributors.length > 1 && (
        <section>
          <h2>Who wrote this</h2>
          <table className="report-table">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col" className="num">Share of added text</th>
              </tr>
            </thead>
            <tbody>
              {data.contributors.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td className="num">{share(c.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="report-note">The figures in this report include the edits from all accounts.</p>
        </section>
      )}

      <section className="report-keep">
        <h2>Where the text came from</h2>
        <div className="composition-bar" aria-hidden="true">
          {groups.map((g) => (
            <span key={g.key} className={`seg-${g.key}`} style={{ flexGrow: g.chars }} />
          ))}
        </div>
        <table className="report-table">
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col" className="num">Share of the text</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.key}>
                <td>
                  <i className={`swatch seg-${groupOf(s.key)}`} aria-hidden="true" /> {SOURCE_INFO[s.key].label}
                </td>
                <td className="num">{percent(s.chars, total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>{sections ? "Sections" : "Paragraphs"}</h2>
        <table className="report-table report-passages">
          <thead>
            <tr>
              <th scope="col">{sections ? "Section" : "¶"}</th>
              <th scope="col">Main source</th>
              <th scope="col">Details</th>
              <th scope="col" className="num">Writing time</th>
            </tr>
          </thead>
          <tbody>
            {map.passages.map((p) => {
              const trait = passageTrait(p);
              return (
                <tr key={p.id}>
                  <td>
                    {p.number !== null && <span className="report-number">¶{p.number} </span>}
                    <span className="report-quote">{excerptOf(p.title, 90)}</span>
                  </td>
                  <td className="report-nowrap">
                    {trait && (
                      <>
                        <i className={`swatch seg-${trait.group}`} aria-hidden="true" /> {trait.label}
                        {trait.share < 0.95 && ` ${Math.round(trait.share * 100)}%`}
                      </>
                    )}
                  </td>
                  <td>{passageLine(p)}</td>
                  <td className="num report-nowrap">{formatDuration(times.get(p.id) ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="report-note">
          Writing time counts only time spent typing, pasting or deleting, without pauses of 2 minutes or more. Text that was moved counts
          where it is now.
          {a.timeSpent.onDeletedMs >= 30_000 && ` A further ${formatDuration(a.timeSpent.onDeletedMs)} went into text that is no longer in the Doc.`}
        </p>
      </section>

      <section>
        <h2>Text that wasn't typed</h2>
        <p className="report-note report-lead">
          Each row is a chunk of text that appeared in a single edit: pasted in, moved from another part of the Doc, or added all at
          once. “Still in Doc” shows how much of it the writer kept. An “Added all at once” row is not necessarily a paste: it can also be
          voice typing, Smart Compose, an accepted suggestion, or text written in another app.
        </p>
        {ledger.length ? (
          <table className="report-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What</th>
                <th scope="col" className="num">Words</th>
                <th scope="col" className="num">Still in Doc</th>
              </tr>
            </thead>
            {OUTCOME_ORDER.map((outcome) => {
              const rows = ledger.filter((e) => outcomeOf(e) === outcome);
              if (!rows.length) return null;
              return (
                <tbody key={outcome}>
                  <tr className="report-group">
                    <th colSpan={4} scope="colgroup">
                      {OUTCOME_INFO[outcome].name} · {rows.length}
                      <span className="report-muted"> — {OUTCOME_INFO[outcome].hint}</span>
                    </th>
                  </tr>
                  {rows.map((e) => (
                    <tr key={e.seq}>
                      <td className="report-nowrap">
                        {formatDay(e.t)}
                        <br />
                        {formatTime(e.t)}
                        <br />
                        <span className="report-muted">{LEDGER_KIND[e.src]}</span>
                      </td>
                      <td>
                        <span className="report-quote">{quoted(e.excerpt)}</span>
                        {isGone(e) && (
                          <span className="report-comment">
                            {[removedLine(e), placeLine(e, text) ? `In its place now: ${placeLine(e, text)}.` : e.cut ? "The writer wrote nothing in its place." : null]
                              .filter(Boolean)
                              .join(" ")}
                          </span>
                        )}
                        {e.annotation && (
                          <span className="report-comment">
                            Comment{authorOf(data, e.annotation.id)}: {ANNOTATION_KIND_INFO[e.annotation.kind].label}
                            {e.annotation.citation && ` · ${e.annotation.citation}`}
                            {e.annotation.note && ` · ${e.annotation.note}`}
                          </span>
                        )}
                      </td>
                      <td className="num">{formatNumber(e.words)}</td>
                      <td className="num">{percent(e.surviving, e.chars)}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        ) : (
          <p>Nothing was pasted.</p>
        )}
      </section>

      <section>
        <h2>Writing by day</h2>
        <div className="report-keep">
          <WritingDays sessions={pacing.sessions} />
        </div>
        <table className="report-table">
          <thead>
            <tr>
              <th scope="col">Session</th>
              <th scope="col">When</th>
              <th scope="col" className="num">Writing time</th>
              <th scope="col" className="num">Added</th>
              <th scope="col" className="num">Deleted</th>
            </tr>
          </thead>
          <tbody>
            {pacing.sessions.map((s) => (
              <tr key={s.index}>
                <td>{s.index + 1}</td>
                <td>
                  {formatDay(s.start)}, {formatTime(s.start)}–{formatTime(s.end)}
                </td>
                <td className="num">{s.elided ? "private" : formatDuration(s.activeMs ?? 0)}</td>
                <td className="num">+{formatNumber(s.added)}</td>
                <td className="num">−{formatNumber(s.deleted)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Comments</h2>
        <p className="report-note report-lead">
          Comments that the writer and the reviewers added in Breadcrumb, to explain a paste, a session or a passage.
          {data.commentsReadAt !== null &&
            ` Breadcrumb saves them in the Doc's comments in Google Docs, with any replies written there. Read from Google Docs ${formatDay(data.commentsReadAt)} at ${formatTime(data.commentsReadAt)}.`}
        </p>
        {data.comments.length ? (
          <ul className="report-comments">
            {data.comments.map((c) => (
              <li key={c.id}>
                <p className="report-comment-head">
                  <strong>{c.author ?? "Saved only in the browser that made this report"}</strong>
                  {c.createdAt ? <span className="report-muted"> · {formatDateTime(c.createdAt)}</span> : null}
                  {c.resolved && <span className="report-muted"> · Resolved in Google Docs</span>}
                </p>
                {c.about && <p className="report-muted">On: {c.about}</p>}
                <p>
                  <strong>{ANNOTATION_KIND_INFO[c.kind].label}</strong>
                  {c.citation && ` · Source: ${c.citation}`}
                </p>
                {c.note && <p className="report-comment-note">{c.note}</p>}
                {c.replies.map((r, i) => (
                  <p key={i} className="report-reply">
                    <strong>{r.author}</strong>
                    <span className="report-muted"> · {formatDateTime(r.createdAt)}</span>
                    <br />
                    {r.text}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p>No one has added a comment.</p>
        )}
      </section>

      <section className="report-reading">
        <h2>How to read this report</h2>
        <p>
          Breadcrumb reads the Doc's edit history from Google Docs. The history records what changed and when. It does not record
          where text came from, so Breadcrumb names a source only when the history or this computer shows it.
          {" "}The history comes from Google's servers.
          {data.livePastes > 0
            ? ` Breadcrumb also saw ${plural(data.livePastes, "paste")} on the computer that made this report. A report made on another computer shows that text as “Added all at once”.`
            : ""}
        </p>
        <dl className="report-terms">
          {sources.map((s) => (
            <div key={s.key}>
              <dt>{SOURCE_INFO[s.key].label}</dt>
              <dd>{SOURCE_INFO[s.key].hint}</dd>
            </div>
          ))}
          <div>
            <dt>Session</dt>
            <dd>One sitting. A break of 10 minutes or more starts a new session.</dd>
          </div>
          <div>
            <dt>Writing time</dt>
            <dd>The time spent writing. Breadcrumb does not count pauses of 2 minutes or more.</dd>
          </div>
          <div>
            <dt>Revision</dt>
            <dd>How much the writer revised: the number of characters deleted for each 100 characters added.</dd>
          </div>
          <div>
            <dt>Still in Doc</dt>
            <dd>
              The percentage of a pasted or added passage that is still in the text, wherever it was moved to. 0% means that the
              writer later deleted or rewrote all of it.
            </dd>
          </div>
        </dl>
        <p className="report-note">
          These figures describe how the text was entered, not whose ideas it holds. A large block can be a paste, voice typing, an
          accepted suggestion or text written in a different app. Breadcrumb asks about these places, and only the writer can answer.
        </p>
      </section>

      <SourceTextSection data={data} />
    </article>
  );
}

/**
 * The whole text as it is now, with each piece that wasn't typed marked in its source's colour and underline (report.css):
 * the same colours as the sources bar, and an underline style so colour is not the only cue. Typed text stays plain. It comes last, since it is as long as the Doc.
 */
function SourceTextSection({ data }: { data: ReportData }) {
  const paragraphs = sourceParagraphs(data.analysis, data.outline);
  const present = SOURCE_ORDER.filter((key) => key !== "typed" && paragraphs.some((p) => p.runs.some((r) => r.key === key)));
  return (
    <section className="report-source-text">
      <h2>The text, coloured by source</h2>
      <p className="report-note report-lead">
        The Doc's text as it is now. Text with no colour was typed in the Doc. Each other piece is marked with the colour and underline of
        where it came from. A piece that moved keeps the source it had when it first appeared.
      </p>
      {present.length > 0 && (
        <ul className="source-text-key">
          {present.map((key) => {
            const group = key === "annotated" ? "annotated" : groupOf(key);
            return (
              <li key={key}>
                <mark className={`source-mark mark-${group}`}>
                  {SOURCE_INFO[key].label}
                </mark>
              </li>
            );
          })}
        </ul>
      )}
      <div className="source-text">
        {paragraphs.map((p) => {
          const Tag = p.role === "body" ? "p" : "h3";
          return (
            <Tag key={p.from} className={`source-text-${p.role}`}>
              {p.runs.map((r, i) =>
                r.key === null ? (
                  <span key={i}>{r.text}</span>
                ) : (
                  <mark key={i} className={`source-mark mark-${r.group}`}>
                    <span className="sr-only">[{SOURCE_INFO[r.key].label}:] </span>
                    {r.text}
                    <span className="sr-only"> [end]</span>
                  </mark>
                ),
              )}
            </Tag>
          );
        })}
      </div>
    </section>
  );
}

/** " from Name" for a comment shared in the Doc. */
function authorOf(data: ReportData, id: string): string {
  const author = data.comments.find((c) => c.id === id)?.author;
  return author ? ` from ${author}` : "";
}

/** Wraps an excerpt in quotation marks, unless it already starts with one (a pasted quotation, say). */
function quoted(text: string): string {
  return /^[“"‘']/.test(text) ? text : `“${text}”`;
}

function excerptOf(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}
