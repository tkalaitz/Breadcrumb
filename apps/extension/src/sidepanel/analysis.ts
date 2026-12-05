import { analyze, viewsFromEvents, type Analysis } from "@breadcrumb/analytics";
import type { Annotation, EditEvent } from "@breadcrumb/protocol";

export interface AnalysisRequest {
  id: number;
  events: readonly EditEvent[];
  annotations: readonly Annotation[];
}

export type AnalysisReply = { id: number; analysis: Omit<Analysis, "views"> } | { id: number; error: string };

/**
 * Works out a tab's analysis in a background worker. Only the newest request counts: while one runs, a newer one
 * waits, and any request that was waiting is dropped (its answer would be out of date anyway). Without a worker
 * (one that fails to start, say), the analysis runs on the main thread as before.
 */
export class Analyzer {
  private worker: Worker | null = null;
  private broken = false;
  private seq = 0;
  private running: { id: number; events: readonly EditEvent[]; annotations: readonly Annotation[]; resolve: (a: Analysis | null) => void; reject: (e: Error) => void } | null = null;
  private waiting: { events: readonly EditEvent[]; annotations: readonly Annotation[]; resolve: (a: Analysis | null) => void; reject: (e: Error) => void } | null =
    null;

  /** The analysis of these events, or null when a newer request replaced this one before it ran. */
  run(events: readonly EditEvent[], annotations: readonly Annotation[]): Promise<Analysis | null> {
    return new Promise((resolve, reject) => {
      // A request that never started is out of date now.
      this.waiting?.resolve(null);
      this.waiting = { events, annotations, resolve, reject };
      this.next();
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.running?.resolve(null);
    this.waiting?.resolve(null);
    this.running = this.waiting = null;
  }

  private next(): void {
    if (this.running || !this.waiting) return;
    const { events, annotations, resolve, reject } = this.waiting;
    this.waiting = null;
    const worker = this.start();
    if (!worker) {
      try {
        resolve(analyze(viewsFromEvents(events), { annotations }));
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
      return;
    }
    const id = ++this.seq;
    this.running = { id, events, annotations, resolve, reject };
    worker.postMessage({ id, events, annotations } satisfies AnalysisRequest);
  }

  private start(): Worker | null {
    if (this.worker || this.broken) return this.worker;
    try {
      const worker = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (message: MessageEvent<AnalysisReply>) => this.done(message.data);
      // The worker couldn't load: finish this request, and every later one, on the main thread.
      worker.onerror = (event) => {
        event.preventDefault();
        this.broken = true;
        worker.terminate();
        this.worker = null;
        const running = this.running;
        this.running = null;
        if (running) {
          // A newer request supersedes it; otherwise it runs again, here.
          if (this.waiting) running.resolve(null);
          else this.waiting = { events: running.events, annotations: running.annotations, resolve: running.resolve, reject: running.reject };
        }
        this.next();
      };
      this.worker = worker;
    } catch {
      this.broken = true;
    }
    return this.worker;
  }

  private done(reply: AnalysisReply): void {
    const running = this.running;
    if (!running || running.id !== reply.id) return;
    this.running = null;
    if ("error" in reply) running.reject(new Error(reply.error));
    // The sessions are rebuilt here from the same events: quick, and cheaper than sending them back.
    else running.resolve({ ...reply.analysis, views: viewsFromEvents(running.events) });
    this.next();
  }
}
