import type { JSONContent } from "@tiptap/core";
import type { Annotation, EditEvent } from "@breadcrumb/protocol";
import type { CapturedChange } from "./capture/extension";
import { saveDraft, type Draft } from "./storage";

export type SaveStatus = "saved" | "pending" | "saving" | "error";

export interface RecorderSnapshot {
  events: EditEvent[];
  annotations: Annotation[];
  status: SaveStatus;
}

const SAVE_DELAY_MS = 800;

/**
 * Owns a draft while it's open: stamps captured changes into events, keeps annotations,
 * and saves the document and its history together so they can never drift apart.
 */
export class DraftRecorder {
  private snapshot: RecorderSnapshot;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private getDoc: () => JSONContent | null = () => this.draft.doc;

  constructor(private readonly draft: Draft) {
    this.snapshot = { events: draft.events, annotations: draft.annotations, status: "saved" };
  }

  attachDocument(getDoc: () => JSONContent): void {
    this.getDoc = getDoc;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): RecorderSnapshot => this.snapshot;

  private update(patch: Partial<RecorderSnapshot>, save = true): void {
    this.snapshot = { ...this.snapshot, ...patch, ...(save ? { status: "pending" as const } : {}) };
    this.listeners.forEach((l) => l());
    if (save) this.scheduleSave();
  }

  record(change: CapturedChange): void {
    const events = this.snapshot.events;
    const last = events[events.length - 1];
    const event: EditEvent = {
      v: 1,
      seq: last ? last.seq + 1 : 0,
      t: Math.max(Date.now(), last?.t ?? 0), // never let the clock run backwards
      pos: change.pos,
      del: change.del,
      ins: change.ins,
      src: change.src,
    };
    this.update({ events: [...events, event] });
  }

  upsertAnnotation(annotation: Annotation): void {
    const others = this.snapshot.annotations.filter((a) => a.id !== annotation.id);
    this.update({ annotations: [...others, annotation] });
  }

  removeAnnotation(id: string): void {
    this.update({ annotations: this.snapshot.annotations.filter((a) => a.id !== id) });
  }

  private scheduleSave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.snapshot.status === "saved") return;
    this.update({ status: "saving" }, false);
    try {
      await saveDraft({
        ...this.draft,
        doc: this.getDoc(),
        events: this.snapshot.events,
        annotations: this.snapshot.annotations,
        updatedAt: Date.now(),
      });
      this.update({ status: this.timer ? "pending" : "saved" }, false);
    } catch {
      this.update({ status: "error" }, false);
    }
  }
}
