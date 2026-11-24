import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/core";
import { Download, PanelRightClose, PanelRightOpen } from "lucide-react";
import type { Assignment } from "@breadcrumb/protocol";
import { downloadHtml, downloadText } from "../editor/download";
import { WritingEditor } from "../editor/WritingEditor";
import { Menu } from "../lib/Menu";
import { POLICY_LABEL } from "@breadcrumb/ui";
import { TopBar } from "../lib/TopBar";
import { useAnalysis } from "../lib/useAnalysis";
import { AnnotationDialog, type AnnotationTarget } from "@breadcrumb/ui";
import { ProcessPanel } from "@breadcrumb/ui";
import { DraftRecorder, type SaveStatus } from "../recorder";
import { loadAssignments, loadDraft, type Draft } from "../storage";

export function WritePage({ assignmentId }: { assignmentId: string }) {
  const [state, setState] = useState<{ assignment: Assignment; draft: Draft } | "missing" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const assignment = (await loadAssignments()).find((a) => a.id === assignmentId);
      if (!assignment) return !cancelled && setState("missing");
      const draft = await loadDraft(assignmentId);
      if (!cancelled) setState({ assignment, draft });
    })();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  if (state === null)
    return (
      <>
        <TopBar />
        <p className="page-message muted">Loading your draft…</p>
      </>
    );
  if (state === "missing")
    return (
      <>
        <TopBar />
        <p className="page-message">
          That assignment doesn't exist. <a href="#/">Back to your assignments</a>
        </p>
      </>
    );
  return <Workspace assignment={state.assignment} draft={state.draft} />;
}

const FOCUS_KEY = "breadcrumb:focus-mode";

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Saved in this browser",
  pending: "Saving…",
  saving: "Saving…",
  error: "Couldn't save",
};

function Workspace({ assignment, draft }: { assignment: Assignment; draft: Draft }) {
  const recorder = useMemo(() => new DraftRecorder(draft), [draft]);
  const snapshot = useSyncExternalStore(recorder.subscribe, recorder.getSnapshot);
  const analysis = useAnalysis(snapshot.events, snapshot.annotations);
  const [showSources, setShowSources] = useState(false);
  const [annotating, setAnnotating] = useState<AnnotationTarget | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [focusMode, setFocusMode] = useState(() => {
    try {
      return localStorage.getItem(FOCUS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleFocus = () =>
    setFocusMode((v) => {
      try {
        localStorage.setItem(FOCUS_KEY, v ? "0" : "1");
      } catch {
        /* remembered for this visit only */
      }
      return !v;
    });

  useEffect(() => {
    const flush = () => void recorder.flush();
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [recorder]);

  return (
    <>
      <TopBar>
        <nav aria-label="Breadcrumb trail" className="trail">
          <a href="#/">Assignments</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{assignment.title}</span>
        </nav>
        <span className={`save-status save-${snapshot.status}`} role="status">
          {STATUS_TEXT[snapshot.status]}
        </span>
        {editor && (
          <Menu
            label="Download a copy"
            align="end"
            trigger={<Download size={16} aria-hidden="true" />}
            items={[
              { label: "Web page (.html)", onSelect: () => downloadHtml(editor, assignment.title) },
              { label: "Plain text (.txt)", onSelect: () => downloadText(editor, assignment.title) },
            ]}
          />
        )}
        <button
          type="button"
          className="tool"
          aria-pressed={focusMode}
          aria-label={focusMode ? "Show your process" : "Hide your process (focus mode)"}
          title={focusMode ? "Show your process" : "Focus mode: hide your process"}
          onClick={toggleFocus}
        >
          {focusMode ? <PanelRightOpen size={16} aria-hidden="true" /> : <PanelRightClose size={16} aria-hidden="true" />}
        </button>
      </TopBar>
      <main className={`write-layout${focusMode ? " is-focus" : ""}`}>
        <section className="draft-column" aria-label="Draft">
          <header className="assignment-header">
            <h1>{assignment.title}</h1>
            <details className="prompt" open={snapshot.events.length === 0}>
              <summary>Assignment</summary>
              <p>{assignment.prompt}</p>
              <span className="chip">{POLICY_LABEL[assignment.policyTier]}</span>
            </details>
          </header>
          <WritingEditor
            recorder={recorder}
            initialDoc={draft.doc}
            analysis={analysis}
            showSources={showSources}
            onShowSourcesChange={setShowSources}
            onEditor={setEditor}
          />
        </section>
        {!focusMode && (
          <aside className="process-column" aria-label="Your process">
            <ProcessPanel analysis={analysis} annotations={snapshot.annotations} onAnnotate={setAnnotating} />
          </aside>
        )}
      </main>
      <AnnotationDialog
        target={annotating}
        onSave={(a) => recorder.upsertAnnotation(a)}
        onRemove={(id) => recorder.removeAnnotation(id)}
        onClose={() => setAnnotating(null)}
      />
    </>
  );
}
