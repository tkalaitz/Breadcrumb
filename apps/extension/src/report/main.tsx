import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { analyze, viewsFromEvents } from "@breadcrumb/analytics";
import { contributions, orderedTabs, outlineOf } from "@breadcrumb/gdocs";
// Geist ships with the extension: the report, like the panel, loads nothing from other servers.
import "@fontsource-variable/geist";
import "@breadcrumb/ui/ui.css";
import "./report.css";
import { onePerTarget } from "../comments/format";
import { aboutFromEvents } from "../sidepanel/comments";
import { loadAnnotations, loadImport, loadSharedComments } from "../sidepanel/store";
import { Report, type ReportComment, type ReportData } from "./Report";

/**
 * The report page, opened by the panel's Export report button. It rebuilds the analysis from the history the panel
 * already cached in this browser, shows it as pages, and opens the print dialog, where "Save as PDF" makes the file.
 * URL: report.html?doc=&tab=&title=&user=&signals=[&seen=&partly=][&noprint]
 */
const params = new URLSearchParams(location.search);
const root = createRoot(document.getElementById("root")!);

function fail(message: string): void {
  root.render(<p className="report-error">{message}</p>);
}

async function load(): Promise<ReportData | null> {
  const docId = params.get("doc");
  if (!docId) return null;
  const state = await loadImport(docId);
  if (!state) return null;
  const tabs = orderedTabs(state);
  const tab = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];
  if (!tab || !tab.events.length) return null;
  const user = params.get("user") || null;
  const parts = contributions(state, tab);
  // The same comments as the panel: the Doc's Google Docs comments as the panel last read them, then this browser's.
  const shared = await loadSharedComments(docId);
  const sharedHere = (shared?.comments ?? []).filter((c) => c.tab === tab.id);
  const local = await loadAnnotations(docId, tab.id);
  const comments: ReportComment[] = [
    ...[...sharedHere]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((c) => ({
        id: c.annotation.id,
        author: c.author,
        createdAt: c.createdAt || null,
        about: c.about,
        kind: c.annotation.kind,
        ...(c.annotation.citation ? { citation: c.annotation.citation } : {}),
        ...(c.annotation.note ? { note: c.annotation.note } : {}),
        resolved: c.resolved,
        replies: c.replies,
      })),
    ...local.map((a) => {
      const about = aboutFromEvents(tab.events, a);
      return {
        id: a.id,
        author: null,
        createdAt: null,
        about: [about.title, about.detail].filter(Boolean).join(" – "),
        kind: a.kind,
        ...(a.citation ? { citation: a.citation } : {}),
        ...(a.note ? { note: a.note } : {}),
        resolved: false,
        replies: [],
      };
    }),
  ];
  const annotations = [...onePerTarget(sharedHere).map((c) => c.annotation), ...local];
  return {
    title: params.get("title") ?? "",
    tabTitle: tabs.length > 1 ? (tab.title ?? `Tab ${tabs.indexOf(tab) + 1}`) : null,
    revisions: state.lastRevision,
    analysis: analyze(viewsFromEvents(tab.events), { annotations }),
    outline: outlineOf(tab),
    contributors: parts.map((p) => ({
      // The same names as the panel: you are "You"; otherwise the main author is "The writer".
      label: p.author === user ? "You" : p.author === parts[0]!.author ? "The writer" : `Account ${state.authors.indexOf(p.author) + 1}`,
      share: p.share,
    })),
    livePastes: Number(params.get("signals") ?? 0),
    // Worked out by the panel, which knows when this browser had the Doc open.
    seenHere: params.has("seen") ? { seen: Number(params.get("seen")), partly: Number(params.get("partly") ?? 0) } : null,
    comments,
    commentsReadAt: shared?.at ?? null,
    generatedAt: Date.now(),
  };
}

const data = await load().catch(() => null);
if (!data) {
  fail("Breadcrumb cannot make this report. Open the Doc's side panel, wait until it is up to date, then export again.");
} else {
  document.title = `${data.title || "Untitled document"} – Breadcrumb report`;
  root.render(
    <StrictMode>
      <div className="report-toolbar">
        <button type="button" className="button button-primary" onClick={() => print()}>
          Save as PDF
        </button>
        <span>In the print dialog, set the destination to “Save as PDF”.</span>
      </div>
      <Report data={data} />
    </StrictMode>,
  );
  // Open the print dialog once the page and its fonts have drawn.
  if (!params.has("noprint")) {
    await document.fonts.ready;
    requestAnimationFrame(() => requestAnimationFrame(() => print()));
  }
}
