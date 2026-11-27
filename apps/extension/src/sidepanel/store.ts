import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";
import { IMPORT_VERSION, type ImportState, type Perspective } from "@breadcrumb/gdocs";
import type { Annotation } from "@breadcrumb/protocol";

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
      }
    }
  } catch {
    /* storage is blocked: nothing is kept either */
  }
}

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

/** A writer/reviewer choice the user made for one Doc tab, overriding Breadcrumb's automatic guess. */
export async function loadViewAs(docId: string, tab: string): Promise<Perspective | null> {
  try {
    return (await get<Perspective>(`viewas:${docId}:${tab}`, db())) ?? null;
  } catch {
    return null;
  }
}

export async function saveViewAs(docId: string, tab: string, value: Perspective | null): Promise<void> {
  try {
    if (value) await set(`viewas:${docId}:${tab}`, value, db());
    else await del(`viewas:${docId}:${tab}`, db());
  } catch {
    /* the choice lasts for this visit only */
  }
}

/** Whether this browser has seen the tour for a view. Once per view, so a reviewer who also writes sees both. */
export async function loadTourSeen(perspective: Perspective): Promise<boolean> {
  try {
    return (await get<boolean>(`tour:${perspective}`, db())) ?? false;
  } catch {
    return true; // storage is blocked: don't show the tour on every visit
  }
}

export async function saveTourSeen(perspective: Perspective): Promise<void> {
  try {
    await set(`tour:${perspective}`, true, db());
  } catch {
    /* the tour shows again next time */
  }
}
