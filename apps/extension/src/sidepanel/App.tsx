import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@breadcrumb/analytics";
import {
  applyChangelog,
  applyLateSignals,
  contributions,
  createImportState,
  ImportError,
  orderedTabs,
  outlineOf,
  type Outline,
  type ImportState,
  type TabState,
} from "@breadcrumb/gdocs";
import type { Annotation } from "@breadcrumb/protocol";
import {
  AnnotationDialog,
  formatNumber,
  formatRelative,
  InfoTip,
  Logo,
  plural,
  coverageOf,
  describeCoverage,
  ProcessPanel,
  TipHeading,
  type AnnotationTarget,
  type TipContent,
} from "@breadcrumb/ui";
import type { DocInfo, OpenTimes } from "../messages";
import { NotConnectedError, type Bridge } from "./bridge";
import {
  dropImport,
  forgetImport,
  KEEP_DAYS,
  loadImport,
  loadTourSeen,
  saveImport,
  saveTourSeen,
  sweepImports,
} from "./store";
import { usePointer } from "./pointer";
import { useDocColours } from "./colours";
import { GOOGLE_CLIENT_ID } from "../comments/google";
import { Tour } from "./Tour";
import { TOUR } from "./tourSteps";
import { InviteReviewer } from "./InviteReviewer";
import { Analyzer } from "./analysis";
import { aboutFromEvents, CommentsLine, commentsAbout, useDocComments } from "./comments";

const CHUNK = 500;
const POLL_MS = 8_000;

type Sync = { phase: "reading"; done: number; total: number } | { phase: "idle"; checkedAt: number } | { phase: "error"; message: string };

type View =
  | { kind: "starting" }
  | { kind: "no-doc" }
  | { kind: "not-connected"; tabId: number }
  | { kind: "no-access"; info: DocInfo }
  | { kind: "doc"; tabId: number; info: DocInfo; state: ImportState; version: number; sync: Sync };

function useDocHistory(bridge: Bridge) {
  const [view, setView] = useState<View>({ kind: "starting" });
  const active = useRef<{ tabId: number; docId: string } | null>(null);
  const stateRef = useRef<ImportState | null>(null);
  const syncing = useRef(false);

  const patchDoc = (patch: (v: Extract<View, { kind: "doc" }>) => Partial<Extract<View, { kind: "doc" }>>) =>
    setView((v) => (v.kind === "doc" ? { ...v, ...patch(v) } : v));

  const sync = useCallback(
    async (retried = false): Promise<void> => {
      const doc = active.current;
      const state = stateRef.current;
      if (!doc || !state || syncing.current) return;
      syncing.current = true;
      try {
        const { latest } = await bridge.request(doc.tabId, { type: "bc:latest", hint: state.lastRevision });
        const signals = await bridge.signals(doc.docId);
        let changed = applyLateSignals(state, signals) > 0;
        if (latest > state.lastRevision) {
          changed = true;
          for (let start = state.lastRevision + 1; start <= latest; start += CHUNK) {
            const end = Math.min(latest, start + CHUNK - 1);
            const { changelog } = await bridge.request(doc.tabId, { type: "bc:range", start, end });
            if (active.current !== doc) return;
            applyChangelog(state, changelog, signals);
            patchDoc((v) => ({ version: v.version + 1, sync: { phase: "reading", done: end, total: latest } }));
          }
          applyLateSignals(state, signals);
        }
        if (changed) await saveImport(doc.docId, state);
        // The analysis reruns when `version` moves, which costs real time on a long Doc: move it only when the
        // history changed, not on every check that finds nothing new.
        patchDoc((v) => ({ version: changed ? v.version + 1 : v.version, sync: { phase: "idle", checkedAt: Date.now() } }));
      } catch (err) {
        if (err instanceof NotConnectedError) {
          setView({ kind: "not-connected", tabId: doc.tabId });
        } else if (err instanceof ImportError && !retried) {
          // The cached history no longer lines up (for example, after an update to the converter). Start over.
          stateRef.current = createImportState();
          patchDoc((v) => ({ state: stateRef.current!, version: v.version + 1 }));
          syncing.current = false;
          return sync(true);
        } else {
          patchDoc(() => ({ sync: { phase: "error", message: err instanceof Error ? err.message : String(err) } }));
        }
      } finally {
        syncing.current = false;
      }
    },
    [bridge],
  );

  const connect = useCallback(async () => {
    const tab = await bridge.activeTab();
    if (!tab?.docId) {
      active.current = null;
      setView({ kind: "no-doc" });
      return;
    }
    let info: DocInfo;
    try {
      info = await bridge.request(tab.tabId, { type: "bc:info" });
    } catch {
      active.current = null;
      setView({ kind: "not-connected", tabId: tab.tabId });
      return;
    }
    const same = active.current?.docId === tab.docId && active.current.tabId === tab.tabId;
    if (same) {
      patchDoc(() => ({ info })); // e.g. the writer switched Docs tabs
      return;
    }
    if (info.access === "no-history") {
      active.current = null;
      // Access was removed, or never given: keep no copy of a history this account can no longer read.
      void dropImport(tab.docId);
      setView({ kind: "no-access", info });
      return;
    }
    const doc = { tabId: tab.tabId, docId: tab.docId };
    active.current = doc;
    const cached = await loadImport(tab.docId);
    if (active.current !== doc) return;
    stateRef.current = cached ?? createImportState();
    setView({ kind: "doc", tabId: tab.tabId, info, state: stateRef.current, version: 0, sync: { phase: "reading", done: 0, total: 0 } });
    void sync();
  }, [bridge, sync]);

  useEffect(() => {
    void connect();
    const stop = bridge.onActiveTabChange(() => void connect());
    const poll = setInterval(() => document.visibilityState === "visible" && void sync(), POLL_MS);
    return () => {
      stop();
      clearInterval(poll);
    };
  }, [bridge, connect, sync]);

  return { view, retry: () => void sync() };
}

export function App({ bridge }: { bridge: Bridge }) {
  const { view, retry } = useDocHistory(bridge);
  // Histories of Docs not opened for a while are deleted (see KEEP_DAYS).
  useEffect(() => void sweepImports(), []);

  if (view.kind === "starting") return <Shell>{null}</Shell>;
  if (view.kind === "no-doc") {
    return (
      <Shell>
        <div className="sp-empty">
          <TipHeading as="h1" label="About Breadcrumb" tip="Breadcrumb shows the writing process of a Doc: the sessions, the revisions and the sources of the text.">
            Open a Google Doc
          </TipHeading>
        </div>
      </Shell>
    );
  }
  if (view.kind === "not-connected") {
    return (
      <Shell>
        <div className="sp-empty">
          <TipHeading
            as="h1"
            label="Why reload"
            tip={["Breadcrumb connects only to a Doc that you open after you install or update Breadcrumb.", "A reload does not change your Doc."]}
          >
            Reload this Doc to connect
          </TipHeading>
          <button type="button" className="button button-primary" onClick={() => bridge.reloadTab(view.tabId)}>
            Reload the Doc
          </button>
        </div>
      </Shell>
    );
  }
  if (view.kind === "no-access") {
    return (
      <Shell>
        <div className="sp-empty">
          <TipHeading as="h1" label="Why" tip="Google shows the edit history of a Doc only to people who can edit the Doc.">
            Breadcrumb needs edit access
          </TipHeading>
          <p className="muted">
            To review this Doc, ask the writer to share it with you as an <strong>Editor</strong>.
          </p>
        </div>
      </Shell>
    );
  }
  return <DocView key={view.info.docId} view={view} bridge={bridge} onRetry={retry} />;
}

function DocView({ view, bridge, onRetry }: { view: Extract<View, { kind: "doc" }>; bridge: Bridge; onRetry: () => void }) {
  const { info, state, sync, version } = view;
  const tabs = useMemo(() => orderedTabs(state), [state, version]);
  const scope = tabs.length > 1 ? "tab" : "Doc";
  const [chosenTab, setChosenTab] = useState<string | null>(null);
  const followTab = info.docsTab && tabs.some((t) => t.id === info.docsTab) ? info.docsTab : null;
  const tab = tabs.find((t) => t.id === (chosenTab ?? followTab)) ?? tabs[0];

  useEffect(() => setChosenTab(null), [info.docsTab]);

  // Comments: Google Docs comments on the Doc once a Google account is connected, otherwise only in this browser.
  const comments = useDocComments(bridge.comments, info.docId);
  const annotations = useMemo(() => (tab ? comments.forTab(tab.id) : []), [comments.forTab, tab?.id]);
  // What a comment that was only in this browser is about, in words, for its text in Google Docs.
  const aboutOf = (tabId: string, a: Annotation) => aboutFromEvents(tabs.find((t) => t.id === tabId)?.events ?? [], a);

  const reading = sync.phase === "reading";
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // The outline is read with the analysis, so its positions belong to the same text.
  const [outline, setOutline] = useState<Outline[]>([]);
  const [annotating, setAnnotating] = useState<AnnotationTarget | null>(null);
  // Only its author can change a comment in Google Docs: someone else's opens to read.
  const editing = annotating?.existing ? comments.byId.get(annotating.existing.id) : undefined;
  const lockedBy = editing && !editing.mine ? editing.author : undefined;
  const pointer = usePointer(bridge, view.tabId, tab?.id ?? null);
  const colourDoc = useDocColours(bridge, view.tabId, tab?.id ?? null);
  const seenHere = useSeenHere(bridge, info.docId);
  const coverage = useMemo(
    () => (analysis ? coverageOf(analysis.pacing.sessions, seenHere.open, seenHere.signalTimes) : null),
    [analysis, seenHere],
  );
  // The analysis runs in a background worker, so the panel stays responsive while a long Doc is worked out.
  const analyzer = useMemo(() => new Analyzer(), []);
  useEffect(() => () => analyzer.dispose(), [analyzer]);
  useEffect(() => {
    if (reading || !tab) return;
    let current = true;
    const outline = outlineOf(tab);
    if (!tab.events.length) {
      setAnalysis(null);
      setOutline(outline);
      return;
    }
    // A copy of the events as they are now: the history can change while the worker runs.
    analyzer.run(tab.events.slice(), annotations).then(
      (next) => {
        if (!current || !next) return;
        setAnalysis(next);
        setOutline(outline);
      },
      (err) => console.error("Breadcrumb could not analyse this Doc", err),
    );
    return () => {
      current = false;
    };
  }, [tab, version, annotations, reading, analyzer]);

  // The tour plays once in this browser, the first time a Doc's analysis is on screen. ?tour plays it anyway.
  const [touring, setTouring] = useState(false);
  const tourChecked = useRef(false);
  useEffect(() => {
    if (!analysis || reading || tourChecked.current) return;
    tourChecked.current = true;
    if (new URLSearchParams(location.search).has("tour")) setTouring(true);
    else void loadTourSeen().then((seen) => !seen && setTouring(true));
  }, [analysis, reading]);
  const endTour = useCallback(() => {
    setTouring(false);
    void saveTourSeen();
  }, []);

  // The report rebuilds this view from the history cached in this browser, as pages ready to save as a PDF.
  const exportReport = async () => {
    if (!tab) return;
    // The report reads the comments the panel saved: read them from Google Docs first, so the report has the latest.
    await comments.refresh();
    const q = new URLSearchParams({
      doc: info.docId,
      tab: tab.id,
      title: info.title,
      user: info.signedInUser ?? "",
      signals: String(state.usedSignals.length),
      ...(coverage ? { seen: String(coverage.seen), partly: String(coverage.partly) } : {}),
    });
    bridge.openPage(`report.html?${q}`);
  };

  return (
    <Shell
      action={
        <>
          <button type="button" className="button button-small" onClick={() => void exportReport()} disabled={!analysis || reading} data-tour="export">
            Export report
          </button>
          <button type="button" className="info-tip sp-help" onClick={() => setTouring(true)} disabled={!analysis} aria-label="Show the tour">
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
              <path
                d="M6.3 6.3a1.75 1.75 0 1 1 2.5 1.6c-.5.25-.8.6-.8 1.15v.35"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <circle cx="8" cy="11.4" r="0.9" fill="currentColor" />
            </svg>
          </button>
        </>
      }
    >
      <div className="sp-doc">
        <h1 className="sp-title">{info.title || "Untitled document"}</h1>
        <SyncLine sync={sync} revisions={state.lastRevision} onRetry={onRetry} />
        <InviteReviewer bridge={bridge} tabId={view.tabId} />
        <CommentsLine comments={comments} onShareLocal={() => void comments.shareLocal(aboutOf)} />
      </div>

      {/* Which Docs tab, when the Doc has more than one. */}
      {tabs.length > 1 && (
        <div className="sp-controls">
          <label className="field sp-tab-select">
            <span>Docs tab</span>
            <select value={tab?.id} onChange={(e) => setChosenTab(e.target.value)}>
              {tabs.map((t, i) => (
                <option key={t.id} value={t.id}>
                  {t.title ?? `Tab ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {reading && !analysis ? null : (
        <ProcessPanel
          analysis={analysis}
          outline={outline}
          annotations={annotations}
          about={about(state.usedSignals.length)}
          locate={pointer.locate}
          colourDoc={colourDoc}
          coverage={coverage && describeCoverage(coverage)}
          onAnnotate={setAnnotating}
          commentAuthor={(id) => comments.byId.get(id)?.author}
        >
          {tab && <Contributors state={state} tab={tab} signedInUser={info.signedInUser} scope={scope} />}
        </ProcessPanel>
      )}

      {pointer.line}
      <span className="sr-only" role="status">
        {pointer.announcement}
      </span>

      <AnnotationDialog
        target={annotating}
        about={commentsAbout(comments)}
        lockedBy={lockedBy}
        onSave={(a) => tab && annotating && void comments.save(tab.id, a, { title: annotating.title, detail: annotating.detail })}
        onRemove={(id) => tab && void comments.remove(tab.id, id)}
        onClose={() => setAnnotating(null)}
      />

      <CacheNote docId={info.docId} />

      {touring && analysis && <Tour steps={TOUR} onClose={endTour} />}
    </Shell>
  );
}

/**
 * When this browser had the Doc open with Breadcrumb running, and the times of the pastes it noted: read again every
 * half minute, as the page adds to them.
 */
function useSeenHere(bridge: Bridge, docId: string): { open: OpenTimes; signalTimes: number[] } {
  const [seen, setSeen] = useState<{ open: OpenTimes; signalTimes: number[] }>({ open: [], signalTimes: [] });
  useEffect(() => {
    let current = true;
    const read = async () => {
      const [open, signals] = await Promise.all([bridge.openTimes(docId), bridge.signals(docId)]);
      if (current) setSeen({ open, signalTimes: signals.map((s) => s.t) });
    };
    void read().catch(() => {});
    const id = setInterval(() => void read().catch(() => {}), 30_000);
    return () => {
      current = false;
      clearInterval(id);
    };
  }, [bridge, docId]);
  return seen;
}

function about(livePastes: number): TipContent {
  return [
    "Breadcrumb builds this from the Doc's edit history, which comes from Google's servers.",
    "Everyone who can edit the Doc sees the same history in Breadcrumb, and in Version history in Google Docs.",
    ...(livePastes > 0
      ? [
          `Breadcrumb also saw ${plural(livePastes, "paste")} on this computer while the Doc was open, and labels that text “Pasted from elsewhere”. Only this computer knows about these pastes, so Breadcrumb on other computers shows that text as “Added all at once”.`,
        ]
      : []),
    GOOGLE_CLIENT_ID
      ? "Comments are shared in the Doc's comments in Google Docs once you connect your Google account. Until then, they stay in this browser."
      : "Comments stay in this browser.",
  ];
}

const PRIVACY: TipContent = [
  "Breadcrumb uses your Google account to read the edit history of a Doc from Google.",
  "Breadcrumb records pastes, and the times when a Doc is open, while the Doc is open in this browser. It never records the text.",
  `This browser keeps a copy of each Doc's edit history for ${KEEP_DAYS} days after you last open the Doc.`,
  ...(GOOGLE_CLIENT_ID
    ? [
        "If you connect your Google account, Breadcrumb adds your comments to the Doc's comments in Google Docs and reads the Breadcrumb comments that are already there. It reads and changes nothing else in your Google account.",
      ]
    : []),
  "Breadcrumb sends no data to any server other than Google's.",
];

/**
 * The foot of the panel: how long this browser keeps the Doc's history, and a way to delete it now (for example, on
 * a shared computer). The writer's comments are not deleted.
 */
function CacheNote({ docId }: { docId: string }) {
  const [gone, setGone] = useState(false);
  useEffect(() => setGone(false), [docId]);
  return (
    <p className="sp-cache" role="status">
      {gone ? (
        "Breadcrumb deleted its copy of this Doc's history from this browser. It reads the history from Google again the next time that you open the Doc."
      ) : (
        <>
          This browser keeps a copy of this Doc's edit history for {KEEP_DAYS} days after you last open it.{" "}
          <button type="button" className="link-button" onClick={() => void forgetImport(docId).then(() => setGone(true))}>
            Forget it now
          </button>
        </>
      )}
    </p>
  );
}

function Contributors({
  state,
  tab,
  signedInUser,
  scope,
}: {
  state: ImportState;
  tab: TabState;
  signedInUser: string | null;
  scope: "tab" | "Doc";
}) {
  const parts = contributions(state, tab);
  if (parts.length < 2) return null;
  // The signed-in account is always "You"; otherwise whoever added the most text is "The writer".
  const label = (author: string) => {
    if (author === signedInUser) return "You";
    if (author === parts[0]!.author) return "The writer";
    return `Account ${state.authors.indexOf(author) + 1}`;
  };
  return (
    <div className="card sp-contributors">
      <TipHeading
        className="card-title"
        tip={[
          `${plural(parts.length, "Google account")} edited this ${scope}.`,
          "Each share is the part of the added text that came from that account.",
          "The data below includes the edits from all accounts.",
        ]}
        end="Share of added text"
      >
        Who wrote this
      </TipHeading>
      <ul>
        {parts.map((p) => (
          <li key={p.author}>
            <span>{label(p.author)}</span>
            <span className="num">{p.share < 0.01 ? "under 1%" : `${Math.round(p.share * 100)}%`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SyncLine({ sync, revisions, onRetry }: { sync: Sync; revisions: number; onRetry: () => void }) {
  // Screen readers hear the first read start and finish. The panel checks for new edits every 8 seconds,
  // and announcing each check would interrupt someone who is writing.
  const [said, setSaid] = useState<"" | "reading" | "done">("");
  useEffect(() => {
    if (said === "" && sync.phase === "reading" && sync.total > 0) setSaid("reading");
    else if (said === "reading" && sync.phase === "idle") setSaid("done");
  }, [sync, said]);
  const announcement = (
    <span className="sr-only" role="status">
      {said === "reading" ? "Reading the edit history…" : said === "done" ? "The edit history is up to date." : ""}
    </span>
  );

  if (sync.phase === "reading") {
    const pct = sync.total ? Math.round((sync.done / sync.total) * 100) : 0;
    return (
      <div className="sp-sync">
        {announcement}
        <span>{sync.total ? "Reading the edit history…" : "Checking for new edits…"}</span>
        {sync.total > 0 && (
          <progress max={100} value={pct} aria-label="Reading the edit history">
            {pct}%
          </progress>
        )}
      </div>
    );
  }
  if (sync.phase === "error") {
    return (
      <div className="sp-sync sp-sync-error">
        {announcement}
        <span role="alert">{sync.message}</span>
        <button type="button" className="link-button" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="sp-sync muted">
      {announcement}
      {plural(revisions, "edit")} · up to date {formatRelative(sync.checkedAt)}
    </div>
  );
}

function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="sp">
      <header className="sp-header">
        <Logo height={18} />
        <span className="sp-header-end">
          {action}
          <span className="sp-tour-target" data-tour="privacy">
            <InfoTip label="Privacy" tip={PRIVACY} />
          </span>
        </span>
      </header>
      <main className="sp-main">{children}</main>
    </div>
  );
}
