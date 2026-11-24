import { createStore, del, get, set, type UseStore } from "idb-keyval";
import type { JSONContent } from "@tiptap/core";
import type { Annotation, Assignment, EditEvent } from "@breadcrumb/protocol";
import { DEMO_ASSIGNMENT } from "@breadcrumb/samples";

/** A student's work in progress on one assignment. Stays in this browser. */
export interface Draft {
  version: 1;
  assignmentId: string;
  /** Rich document (TipTap JSON). Its plain-text projection always equals replay(events). */
  doc: JSONContent | null;
  events: EditEvent[];
  annotations: Annotation[];
  updatedAt: number;
}

let store: UseStore | null = null;
const memory = new Map<string, unknown>();
/** True when IndexedDB is unavailable (e.g. some private-browsing modes); data then lasts only for this tab. */
export let usingMemoryFallback = false;

function getStore(): UseStore | null {
  if (usingMemoryFallback) return null;
  try {
    store ??= createStore("breadcrumb", "kv");
    return store;
  } catch {
    usingMemoryFallback = true;
    return null;
  }
}

async function read<T>(key: string): Promise<T | undefined> {
  const s = getStore();
  if (s) {
    try {
      return await get<T>(key, s);
    } catch {
      usingMemoryFallback = true;
    }
  }
  return memory.get(key) as T | undefined;
}

async function write(key: string, value: unknown): Promise<void> {
  memory.set(key, value);
  const s = getStore();
  if (!s) return;
  try {
    await set(key, value, s);
  } catch {
    usingMemoryFallback = true;
  }
}

async function remove(key: string): Promise<void> {
  memory.delete(key);
  const s = getStore();
  if (s) await del(key, s).catch(() => undefined);
}

const ASSIGNMENTS = "assignments";
const draftKey = (assignmentId: string) => `draft:${assignmentId}`;

export async function loadAssignments(): Promise<Assignment[]> {
  const existing = await read<Assignment[]>(ASSIGNMENTS);
  if (existing?.length) return existing;
  const seeded = [DEMO_ASSIGNMENT];
  await write(ASSIGNMENTS, seeded);
  return seeded;
}

export function emptyDraft(assignmentId: string): Draft {
  return { version: 1, assignmentId, doc: null, events: [], annotations: [], updatedAt: Date.now() };
}

export async function loadDraft(assignmentId: string): Promise<Draft> {
  return (await read<Draft>(draftKey(assignmentId))) ?? emptyDraft(assignmentId);
}

export async function saveDraft(draft: Draft): Promise<void> {
  await write(draftKey(draft.assignmentId), draft);
}

export async function resetDemo(): Promise<void> {
  const assignments = (await read<Assignment[]>(ASSIGNMENTS)) ?? [];
  await Promise.all(assignments.map((a) => remove(draftKey(a.id))));
  await remove(ASSIGNMENTS);
}
