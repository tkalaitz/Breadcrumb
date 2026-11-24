import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyze, viewsFromEvents, type Analysis } from "@breadcrumb/analytics";
import {
  applyChangelog,
  applyLateSignals,
  contributions,
  createImportState,
  ImportError,
  orderedTabs,
  perspectiveFor,
  signedInShare,
  type ImportState,
  type Perspective,
  type TabState,
} from "@breadcrumb/gdocs";
import type { Annotation } from "@breadcrumb/protocol";
import { AnnotationDialog, formatNumber, formatRelative, plural, ProcessPanel, type AnnotationTarget } from "@breadcrumb/ui";
import type { DocInfo } from "../messages";
import { NotConnectedError, type Bridge } from "./bridge";
import { loadAnnotations, loadImport, loadViewAs, saveAnnotations, saveImport, saveViewAs } from "./store";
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

  if (view.kind === "starting") return <Shell>{null}</Shell>;
  if (view.kind === "no-doc") {
    return (
      <Shell>
        <div className="sp-empty">
          <h1>Open a Google Doc</h1>
          <p className="muted">Breadcrumb shows the writing process of the Doc in the current tab: your sessions, revisions and where the text came from.</p>
        </div>
      </Shell>
    );
  }
  if (view.kind === "not-connected") {
    return (
      <Shell>
        <div className="sp-empty">
          <h1>Reload this Doc to connect</h1>
          <p className="muted">This Doc was opened before Breadcrumb was installed or updated. Reloading the tab connects it. Your Doc isn't changed.</p>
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
          <h1>Breadcrumb can't read this Doc's history</h1>
          <p className="muted">
            Google only shares a Doc's edit history with people who can edit it. If you're reviewing this Doc, ask the writer to share it
            with you as an <strong>Editor</strong>.
          </p>
        </div>
      </Shell>
    );
  }
  return <DocView key={view.info.docId} view={view} onRetry={retry} />;
}

function DocView({ view, onRetry }: { view: Extract<View, { kind: "doc" }>; onRetry: () => void }) {
  const { info, state, sync, version } = view;
  const tabs = useMemo(() => orderedTabs(state), [state, version]);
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
  const [annotating, setAnnotating] = useState<AnnotationTarget | null>(null);
  useEffect(() => {
    if (reading || !tab) return;
    const id = setTimeout(() => setAnalysis(tab.events.length ? analyze(viewsFromEvents(tab.events), { annotations }) : null), 0);
    return () => clearTimeout(id);
  }, [tab, version, annotations, reading]);

  return (
    <Shell>
      <div className="sp-doc">
        <h1 className="sp-title">{info.title || "Untitled document"}</h1>
        <SyncLine sync={sync} revisions={state.lastRevision} onRetry={onRetry} />
      </div>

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
          onChange={chooseView}
        />
      )}

      {reading && !analysis ? (
        <p className="muted">Reading this Doc's history…</p>
      ) : (
        <ProcessPanel
          analysis={analysis}
          annotations={reviewer ? [] : annotations}
          perspective={perspective}
          note={reviewer ? <ReviewerNote /> : <WriterNote livePastes={state.usedSignals.length} />}
          {...(reviewer ? {} : { onAnnotate: setAnnotating })}
        >
          {tab && <Contributors state={state} tab={tab} signedInUser={info.signedInUser} reviewer={reviewer} />}
        </ProcessPanel>
      )}

      <AnnotationDialog
        target={annotating}
        onSave={(a) => updateAnnotations([...annotations.filter((x) => x.id !== a.id), a])}
        onRemove={(id) => updateAnnotations(annotations.filter((x) => x.id !== id))}
        onClose={() => setAnnotating(null)}
      />

      <footer className="sp-footer small muted">
        Breadcrumb reads this Doc's edit history from Google with your own sign-in, and notes pastes while the Doc is open. Nothing
        is sent anywhere else.
      </footer>
    </Shell>
  );
}

function WriterNote({ livePastes }: { livePastes: number }) {
  return (
    <div className="privacy-note">
      <p>
        Built from this Doc's edit history. Anyone with <strong>edit</strong> access to the Doc can see the same view with Breadcrumb,
        just as they can open Docs' own version history.
      </p>
      {livePastes > 0 && (
        <p>
          Pastes Breadcrumb noticed on this computer are labeled for you. Reviewers see them as “added in one block” until records can be
          shared.
        </p>
      )}
    </div>
  );
}

function ReviewerNote() {
  return (
    <div className="privacy-note">
      <p className="sp-verified">
        <span aria-hidden="true">✓</span> Read directly from Google Docs. This history comes from Google's servers, not from the writer's
        computer.
      </p>
      <p>
        You can see this because you can edit this Doc. The writer sees the same view. Notes the writer adds in Breadcrumb aren't shared
        with reviewers yet.
      </p>
    </div>
  );
}

function Contributors({ state, tab, signedInUser, reviewer }: { state: ImportState; tab: TabState; signedInUser: string | null; reviewer: boolean }) {
  const parts = contributions(state, tab);
  if (parts.length < 2) return null;
  // "The writer" always means whoever added the most text; the signed-in account is always "You".
  const label = (author: string) => {
    if (author === signedInUser) return "You";
    if (reviewer && author === parts[0]!.author) return "The writer";
    return `Account ${state.authors.indexOf(author) + 1}`;
  };
  return (
    <div className="sp-contributors">
      <h3>Who wrote this</h3>
      <p className="muted small">{plural(parts.length, "Google account")} edited this tab. The views below include everyone's edits.</p>
      <ul>
        {parts.map((p) => (
          <li key={p.author}>
            <span>{label(p.author)}</span>
            <span className="num">{p.share < 0.01 ? "under 1%" : `${Math.round(p.share * 100)}%`} of text added</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SyncLine({ sync, revisions, onRetry }: { sync: Sync; revisions: number; onRetry: () => void }) {
  if (sync.phase === "reading") {
    const pct = sync.total ? Math.round((sync.done / sync.total) * 100) : 0;
    return (
      <div className="sp-sync" role="status">
        <span>{sync.total ? `Reading history: ${formatNumber(sync.done)} of ${formatNumber(sync.total)} revisions` : "Checking for changes…"}</span>
        {sync.total > 0 && (
          <progress max={100} value={pct} aria-label="Reading history">
            {pct}%
          </progress>
        )}
      </div>
    );
  }
  if (sync.phase === "error") {
    return (
      <div className="sp-sync sp-sync-error" role="alert">
        <span>{sync.message}</span>
        <button type="button" className="link-button" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="sp-sync muted" role="status">
      {plural(revisions, "revision")} · up to date {formatRelative(sync.checkedAt)}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="sp">
      <header className="sp-header">
        <svg viewBox="0 0 32 32" width="18" height="18" aria-hidden="true">
          <circle cx="8" cy="22" r="3.2" fill="currentColor" />
          <circle cx="16" cy="16" r="3.2" fill="currentColor" opacity=".65" />
          <circle cx="24" cy="10" r="3.2" fill="currentColor" opacity=".35" />
        </svg>
        Breadcrumb
      </header>
      <main className="sp-main">{children}</main>
    </div>
  );
}
