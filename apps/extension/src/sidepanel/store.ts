import { createStore, del, get, set, type UseStore } from "idb-keyval";
import type { ImportState, Perspective } from "@breadcrumb/gdocs";
import type { Annotation } from "@breadcrumb/protocol";

let store: UseStore | null = null;
const db = () => (store ??= createStore("breadcrumb-extension", "kv"));

/** The converted history of a Doc, cached so reopening the panel only fetches new revisions. Stays in this browser. */
export async function loadImport(docId: string): Promise<ImportState | undefined> {
  try {
    return await get<ImportState>(`import:${docId}`, db());
  } catch {
    return undefined;
  }
}

export async function saveImport(docId: string, state: ImportState): Promise<void> {
  try {
    await set(`import:${docId}`, state, db());
  } catch {
    /* cache only: the history can always be read again */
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
