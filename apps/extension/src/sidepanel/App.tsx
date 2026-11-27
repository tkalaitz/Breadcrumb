import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyze, viewsFromEvents, type Analysis } from "@breadcrumb/analytics";
import {
  applyChangelog,
  applyLateSignals,
  contributions,
  createImportState,
  ImportError,
  orderedTabs,
  outlineOf,
  type Outline,
  perspectiveFor,
  signedInShare,
  type ImportState,
  type Perspective,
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
  ProcessPanel,
  TipHeading,
  type AnnotationTarget,
  type TipContent,
} from "@breadcrumb/ui";
import type { DocInfo } from "../messages";
import { NotConnectedError, type Bridge } from "./bridge";
import {
  dropImport,
  forgetImport,
  KEEP_DAYS,
  loadAnnotations,
  loadImport,
  loadTourSeen,
  loadViewAs,
  saveAnnotations,
  saveImport,
  saveTourSeen,
  saveViewAs,
  sweepImports,
} from "./store";
import { usePointer } from "./pointer";
import { Tour } from "./Tour";
import { TOUR } from "./tourSteps";
import { InviteReviewer } from "./InviteReviewer";
import { ViewAsSwitch } from "./ViewAsSwitch";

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
        patchDoc((v) => ({ version: v.version + 1, sync: { phase: "idle", checkedAt: Date.now() } }));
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

  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  useEffect(() => {
    if (tab) void loadAnnotations(info.docId, tab.id).then(setAnnotations);
  }, [info.docId, tab?.id]);
  const updateAnnotations = (next: Annotation[]) => {
    setAnnotations(next);
    if (tab) void saveAnnotations(info.docId, tab.id, next);
  };

  const automatic = perspectiveFor(state, tab, info.signedInUser);
  const [chosenView, setChosenView] = useState<Perspective | null>(null);
  useEffect(() => {
    setChosenView(null);
    if (tab) void loadViewAs(info.docId, tab.id).then(setChosenView);
  }, [info.docId, tab?.id]);
  const chooseView = (value: Perspective | null) => {
    setChosenView(value);
    if (tab) void saveViewAs(info.docId, tab.id, value);
  };
  const perspective = chosenView ?? automatic;
  const reviewer = perspective === "reviewer";
  const reading = sync.phase === "reading";
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // The outline is read with the analysis, so its positions belong to the same text.
  const [outline, setOutline] = useState<Outline[]>([]);
  const [annotating, setAnnotating] = useState<AnnotationTarget | null>(null);
  const pointer = usePointer(bridge, view.tabId, tab?.id ?? null);
  useEffect(() => {
    if (reading || !tab) return;
    const id = setTimeout(() => {
      setAnalysis(tab.events.length ? analyze(viewsFromEvents(tab.events), { annotations }) : null);
      setOutline(outlineOf(tab));
    }, 0);
    return () => clearTimeout(id);
  }, [tab, version, annotations, reading]);

  // The tour plays once per view in this browser, the first time a Doc's analysis is on screen. ?tour plays it anyway.
  const [touring, setTouring] = useState<Perspective | null>(null);
  const tourChecked = useRef(false);
  useEffect(() => {
    if (!analysis || reading || tourChecked.current) return;
    tourChecked.current = true;
    if (new URLSearchParams(location.search).has("tour")) setTouring(perspective);
    else void loadTourSeen(perspective).then((seen) => !seen && setTouring(perspective));
  }, [analysis, reading, perspective]);
  const endTour = useCallback(() => {
    setTouring((was) => {
      if (was) void saveTourSeen(was);
      return null;
    });
  }, []);

  // The report rebuilds this view from the history cached in this browser, as pages ready to save as a PDF.
  const exportReport = () => {
    if (!tab) return;
    const q = new URLSearchParams({
      doc: info.docId,
      tab: tab.id,
      as: perspective,
      title: info.title,
      user: info.signedInUser ?? "",
      signals: String(state.usedSignals.length),
    });
    bridge.openPage(`report.html?${q}`);
  };

  return (
    <Shell
      action={
        <>
          <button type="button" className="button button-small" onClick={exportReport} disabled={!analysis || reading} data-tour="export">
            Export report
          </button>
          <button type="button" className="info-tip sp-help" onClick={() => setTouring(perspective)} disabled={!analysis} aria-label="Show the tour">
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
        {!reviewer && <InviteReviewer bridge={bridge} tabId={view.tabId} />}
      </div>

      {/* One row of controls: which Docs tab, and whose view. */}
      <div className={tabs.length > 1 ? "sp-controls sp-controls-2" : "sp-controls"}>
        {tabs.length > 1 && (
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
        )}

        {tab && (
          <ViewAsSwitch
            value={perspective}
            automatic={automatic}
            chosen={chosenView !== null && chosenView !== automatic}
            share={signedInShare(state, tab, info.signedInUser)}
            scope={scope}
            onChange={chooseView}
          />
        )}
      </div>

      {reading && !analysis ? null : (
        <ProcessPanel
          analysis={analysis}
          outline={outline}
          annotations={reviewer ? [] : annotations}
          perspective={perspective}
          about={reviewer ? REVIEWER_ABOUT : writerAbout(state.usedSignals.length)}
          badge={
            reviewer && (
              <span className="pill" data-tour="badge">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                From Google Docs
              </span>
            )
          }
          locate={pointer.locate}
          {...(reviewer ? {} : { onAnnotate: setAnnotating })}
        >
          {tab && <Contributors state={state} tab={tab} signedInUser={info.signedInUser} reviewer={reviewer} scope={scope} />}
        </ProcessPanel>
      )}

      {pointer.line}
      <span className="sr-only" role="status">
        {pointer.announcement}
      </span>

      <AnnotationDialog
        target={annotating}
        about={["Breadcrumb saves this comment in this browser.", "For now, reviewers do not see it."]}
        onSave={(a) => updateAnnotations([...annotations.filter((x) => x.id !== a.id), a])}
        onRemove={(id) => updateAnnotations(annotations.filter((x) => x.id !== id))}
        onClose={() => setAnnotating(null)}
      />

      <CacheNote docId={info.docId} />

      {touring && analysis && <Tour key={touring} steps={TOUR[touring]} onClose={endTour} />}
    </Shell>
  );
}

function writerAbout(livePastes: number): TipContent {
  return [
    "Breadcrumb builds this view from the edit history of this Doc.",
    "Each person who can edit the Doc can see this view with Breadcrumb. These people can also open Version history in Google Docs.",
    ...(livePastes > 0
      ? ["Breadcrumb labels the pastes that it recorded on this computer. Only you see these labels for now. Reviewers see the same text as “Added in one block”."]
      : []),
  ];
}

const REVIEWER_ABOUT: TipContent = [
  "This edit history comes from Google servers, not from the writer's computer.",
  "You can see it because you can edit this Doc. The writer sees the same edit history.",
  "For now, reviewers do not see the comments that the writer adds in Breadcrumb.",
];

const PRIVACY: TipContent = [
  "Breadcrumb uses your Google account to read the edit history of a Doc from Google.",
  "Breadcrumb records pastes while a Doc is open in this browser.",
  `This browser keeps a copy of each Doc's edit history for ${KEEP_DAYS} days after you last open the Doc.`,
  "Breadcrumb sends no data to other servers.",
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
  reviewer,
  scope,
}: {
  state: ImportState;
  tab: TabState;
  signedInUser: string | null;
  reviewer: boolean;
  scope: "tab" | "Doc";
}) {
  const parts = contributions(state, tab);
  if (parts.length < 2) return null;
  // "The writer" always means whoever added the most text; the signed-in account is always "You".
  const label = (author: string) => {
    if (author === signedInUser) return "You";
    if (reviewer && author === parts[0]!.author) return "The writer";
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
