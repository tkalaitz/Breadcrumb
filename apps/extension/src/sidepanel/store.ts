import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";
import { IMPORT_VERSION, type ImportState } from "@breadcrumb/gdocs";
import type { Annotation } from "@breadcrumb/protocol";
import type { SharedComment } from "../comments/format";

let store: UseStore | null = null;
const db = () => (store ??= createStore("breadcrumb-extension", "kv"));

/**
 * How long this browser keeps a Doc's converted history after the Doc was last opened. The history holds the Doc's
 * text, so it shouldn't stay forever, for example on a reviewer's shared computer. Google can always send it again.
 */
export const KEEP_DAYS = 14;
const KEEP_MS = KEEP_DAYS * 86_400_000;

/** Docs forgotten during this visit: their history isn't saved again until the panel is next opened. */
const forgotten = new Set<string>();

/** The converted history of a Doc, cached so reopening the panel only fetches new revisions. Stays in this browser. */
export async function loadImport(docId: string): Promise<ImportState | undefined> {
  try {
    const state = await get<ImportState>(`import:${docId}`, db());
    // A history saved by an older Breadcrumb lacks what this one records (paragraph styles, say): read it again.
    if (state?.version !== IMPORT_VERSION) return undefined;
    await set(`opened:${docId}`, Date.now(), db());
    return state;
  } catch {
    return undefined;
  }
}

export async function saveImport(docId: string, state: ImportState): Promise<void> {
  if (forgotten.has(docId)) return;
  try {
    await set(`import:${docId}`, state, db());
    await set(`opened:${docId}`, Date.now(), db());
  } catch {
    /* cache only: the history can always be read again */
  }
}

/** Deletes this browser's copy of a Doc's history now. The writer's comments stay: Google can't send those again. */
export async function forgetImport(docId: string): Promise<void> {
  forgotten.add(docId);
  await dropImport(docId);
}

/**
 * Deletes this browser's copy of a Doc's history, for example when Google no longer shares the history with this
 * account. Unlike forgetImport, the history is saved again if access comes back during this visit.
 */
export async function dropImport(docId: string): Promise<void> {
  try {
    await del(`import:${docId}`, db());
    await del(`opened:${docId}`, db());
    await del(`shared:${docId}`, db());
  } catch {
    /* nothing to delete */
  }
}

/**
 * Deletes the histories of Docs not opened for KEEP_DAYS. A history saved before this rule existed has no date yet:
 * it gets today's, so nothing disappears the moment Breadcrumb is updated.
 */
export async function sweepImports(now = Date.now()): Promise<void> {
  try {
    for (const key of await keys(db())) {
      if (typeof key !== "string" || !key.startsWith("import:")) continue;
      const docId = key.slice("import:".length);
      const opened = await get<number>(`opened:${docId}`, db());
      if (opened === undefined) await set(`opened:${docId}`, now, db());
      else if (now - opened > KEEP_MS) {
        await del(key, db());
        await del(`opened:${docId}`, db());
        await del(`shared:${docId}`, db());
      }
    }
  } catch {
    /* storage is blocked: nothing is kept either */
  }
}

/** Comments that are only in this browser: written before Google Docs comments were connected, or while signed out. */
export async function loadAnnotations(docId: string, tab: string): Promise<Annotation[]> {
  try {
    return (await get<Annotation[]>(`annotations:${docId}:${tab}`, db())) ?? [];
  } catch {
    return [];
  }
}

export async function saveAnnotations(docId: string, tab: string, annotations: Annotation[]): Promise<void> {
  await set(`annotations:${docId}:${tab}`, annotations, db());
}

/** Every Docs tab's comments that are only in this browser, by tab. */
export async function loadAllAnnotations(docId: string): Promise<Map<string, Annotation[]>> {
  const out = new Map<string, Annotation[]>();
  try {
    const prefix = `annotations:${docId}:`;
    for (const key of await keys(db())) {
      if (typeof key !== "string" || !key.startsWith(prefix)) continue;
      const list = (await get<Annotation[]>(key, db())) ?? [];
      if (list.length) out.set(key.slice(prefix.length), list);
    }
  } catch {
    /* storage is blocked */
  }
  return out;
}

/**
 * The Doc's Google Docs comments as the panel last read them, for the report, which opens without asking Google.
 * Like the history, this copy is deleted with "Forget it now" and after KEEP_DAYS. The comments stay in the Doc.
 */
export async function loadSharedComments(docId: string): Promise<{ at: number; comments: SharedComment[] } | undefined> {
  try {
    return await get<{ at: number; comments: SharedComment[] }>(`shared:${docId}`, db());
  } catch {
    return undefined;
  }
}

export async function saveSharedComments(docId: string, comments: SharedComment[]): Promise<void> {
  if (forgotten.has(docId)) return;
  try {
    await set(`shared:${docId}`, { at: Date.now(), comments }, db());
  } catch {
    /* the report then shows only this browser's comments */
  }
}

/** Whether this browser has seen the tour. */
export async function loadTourSeen(): Promise<boolean> {
  try {
    return (await get<boolean>("tour", db())) ?? false;
  } catch {
    return true; // storage is blocked: don't show the tour on every visit
  }
}

export async function saveTourSeen(): Promise<void> {
  try {
    await set("tour", true, db());
  } catch {
    /* the tour shows again next time */
  }
}
