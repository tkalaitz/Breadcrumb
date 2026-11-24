import { useEffect, useState } from "react";
import { analyze, viewsFromEvents, type Analysis } from "@breadcrumb/analytics";
import type { Annotation, EditEvent } from "@breadcrumb/protocol";

/** Recomputes analytics shortly after the writer pauses, so typing never waits on it. */
export function useAnalysis(events: EditEvent[], annotations: Annotation[], delay = 350): Analysis | null {
  const [analysis, setAnalysis] = useState<Analysis | null>(() => (events.length ? analyze(viewsFromEvents(events), { annotations }) : null));
  useEffect(() => {
    const id = setTimeout(() => setAnalysis(events.length ? analyze(viewsFromEvents(events), { annotations }) : null), delay);
    return () => clearTimeout(id);
  }, [events, annotations, delay]);
  return analysis;
}
