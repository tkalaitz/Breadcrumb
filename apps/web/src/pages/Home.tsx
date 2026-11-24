import { useEffect, useState } from "react";
import { countWords } from "@breadcrumb/analytics";
import { replay, type Assignment } from "@breadcrumb/protocol";
import { Dialog } from "@breadcrumb/ui";
import { formatRelative, plural } from "@breadcrumb/ui";
import { POLICY_LABEL } from "@breadcrumb/ui";
import { TopBar } from "../lib/TopBar";
import { loadAssignments, loadDraft, resetDemo, usingMemoryFallback, type Draft } from "../storage";

export function Home() {
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [confirmReset, setConfirmReset] = useState(false);

  const load = async () => {
    const list = await loadAssignments();
    const loaded = await Promise.all(list.map((a) => loadDraft(a.id)));
    setDrafts(Object.fromEntries(loaded.map((d) => [d.assignmentId, d])));
    setAssignments(list);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <>
      <TopBar />
      <main className="home">
        <h1>Your assignments</h1>
        {usingMemoryFallback && (
          <p className="notice notice-warn">This browser isn't letting Breadcrumb save. Your work will be lost when you close the tab.</p>
        )}
        {assignments === null ? (
          <p className="muted">Loading…</p>
        ) : (
          <ul className="assignment-list">
            {assignments.map((a) => {
              const d = drafts[a.id];
              const words = d?.events.length ? countWords(replay(d.events)) : 0;
              return (
                <li key={a.id} className="assignment-card">
                  <div className="assignment-card-body">
                    <h2>{a.title}</h2>
                    <p>{a.prompt}</p>
                    <div className="meta-row">
                      <span className="chip">{POLICY_LABEL[a.policyTier]}</span>
                      <span className="muted">
                        {d?.events.length ? `Draft: ${plural(words, "word")}, edited ${formatRelative(d.updatedAt)}` : "Not started"}
                      </span>
                    </div>
                  </div>
                  <a className="button button-primary" href={`#/write/${encodeURIComponent(a.id)}`}>
                    {d?.events.length ? "Continue writing" : "Start writing"}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        <footer className="home-footer">
          <p className="muted small">Breadcrumb demo. Everything you write is stored only in this browser.</p>
          <button type="button" className="link-button" onClick={() => setConfirmReset(true)}>
            Reset demo
          </button>
        </footer>
      </main>
      <Dialog open={confirmReset} title="Reset the demo?" onClose={() => setConfirmReset(false)}>
        <p>This permanently deletes every draft and its history from this browser. It can't be undone.</p>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-danger"
            onClick={async () => {
              await resetDemo();
              setConfirmReset(false);
              await load();
            }}
          >
            Delete everything
          </button>
        </div>
      </Dialog>
    </>
  );
}
