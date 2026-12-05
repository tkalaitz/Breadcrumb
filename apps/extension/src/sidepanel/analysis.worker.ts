/**
 * Runs the analysis off the panel's main thread, so a long Doc doesn't freeze the panel while it's worked out.
 * The answer leaves out the sessions (`views`): they repeat every edit, and the panel rebuilds them in a moment.
 */
import { analyze, viewsFromEvents } from "@breadcrumb/analytics";
import type { AnalysisReply, AnalysisRequest } from "./analysis";

self.onmessage = (message: MessageEvent<AnalysisRequest>) => {
  const { id, events, annotations } = message.data;
  let reply: AnalysisReply;
  try {
    const { views: _views, ...analysis } = analyze(viewsFromEvents(events), { annotations });
    reply = { id, analysis };
  } catch (err) {
    reply = { id, error: err instanceof Error ? err.message : String(err) };
  }
  // The per-character times are the one large typed array: hand it over instead of copying it.
  const transfer = "analysis" in reply ? [reply.analysis.timeSpent.perChar.buffer] : [];
  (self as unknown as Worker).postMessage(reply, transfer);
};
