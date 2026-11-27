import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { analyze, viewsFromEvents } from "@breadcrumb/analytics";
import { contributions, orderedTabs, outlineOf, type Perspective } from "@breadcrumb/gdocs";
// Geist ships with the extension: the report, like the panel, loads nothing from other servers.
import "@fontsource-variable/geist";
import "@breadcrumb/ui/ui.css";
import "./report.css";
import { loadAnnotations, loadImport } from "../sidepanel/store";
import { Report, type ReportData } from "./Report";

/**
 * The report page, opened by the panel's Export report button. It rebuilds the analysis from the history the panel
 * already cached in this browser, shows it as pages, and opens the print dialog, where "Save as PDF" makes the file.
 * URL: report.html?doc=&tab=&as=writer|reviewer&title=&user=&signals=[&noprint]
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
  const perspective: Perspective = params.get("as") === "reviewer" ? "reviewer" : "writer";
  const user = params.get("user") || null;
  const parts = contributions(state, tab);
  return {
    title: params.get("title") ?? "",
    tabTitle: tabs.length > 1 ? (tab.title ?? `Tab ${tabs.indexOf(tab) + 1}`) : null,
    perspective,
    revisions: state.lastRevision,
    analysis: analyze(viewsFromEvents(tab.events), { annotations: await loadAnnotations(docId, tab.id) }),
    outline: outlineOf(tab),
    contributors: parts.map((p) => ({
      // The same names as the panel: you are "You"; for a reviewer, the main author is "The writer".
      label: p.author === user ? "You" : perspective === "reviewer" && p.author === parts[0]!.author ? "The writer" : `Account ${state.authors.indexOf(p.author) + 1}`,
      share: p.share,
    })),
    livePastes: perspective === "writer" ? Number(params.get("signals") ?? 0) : 0,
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
