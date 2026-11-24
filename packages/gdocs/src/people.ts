import type { ImportState, TabState } from "./convert";

/**
 * The signed-in user's account ID, as it appears in the Docs page's startup data (`'ogi': '…'`).
 * It's in the same opaque 20-digit form as the user IDs in the revision log, which is what lets
 * Breadcrumb tell "you" from other editors. Returns null if the page doesn't contain it.
 */
export function parseSignedInUser(pageScriptText: string): string | null {
  const m = pageScriptText.match(/['"]ogi['"]\s*:\s*['"](\d{6,})['"]/);
  return m ? m[1]! : null;
}

export interface Contribution {
  /** Opaque account ID from the revision log. */
  author: string;
  /** Characters this account inserted in the tab (including text later deleted). */
  inserted: number;
  share: number;
}

/** Who wrote a tab, by characters inserted, largest first. */
export function contributions(state: ImportState, tab: TabState): Contribution[] {
  const inserted = new Map<number, number>();
  tab.events.forEach((e, i) => {
    const a = tab.eventAuthors[i] ?? -1;
    if (a >= 0 && e.ins) inserted.set(a, (inserted.get(a) ?? 0) + e.ins.length);
  });
  const total = [...inserted.values()].reduce((n, v) => n + v, 0);
  return [...inserted]
    .map(([a, n]) => ({ author: state.authors[a]!, inserted: n, share: total ? n / total : 0 }))
    .sort((x, y) => y.inserted - x.inserted);
}

export type Perspective = "writer" | "reviewer";

/** A signed-in user who wrote at least this share of a tab sees it as its writer. */
export const WRITER_MIN_SHARE = 0.2;

/**
 * Whether the signed-in user is looking at their own writing or reviewing someone else's.
 * Unknown users (no ID found) and empty tabs default to the writer's view, which claims nothing about anyone else.
 */
export function perspectiveFor(state: ImportState, tab: TabState | undefined, signedInUser: string | null): Perspective {
  if (!signedInUser || !tab || tab.events.length === 0) return "writer";
  const parts = contributions(state, tab);
  if (parts.length === 0) return "writer";
  const mine = parts.find((p) => p.author === signedInUser);
  if (!mine) return "reviewer";
  return mine === parts[0] || mine.share >= WRITER_MIN_SHARE ? "writer" : "reviewer";
}

/**
 * The signed-in user's share of the text added to a tab: 0 if they haven't written in it,
 * null if Breadcrumb can't tell who's signed in. Used to explain the automatic perspective.
 */
export function signedInShare(state: ImportState, tab: TabState | undefined, signedInUser: string | null): number | null {
  if (!signedInUser) return null;
  if (!tab) return 0;
  return contributions(state, tab).find((p) => p.author === signedInUser)?.share ?? 0;
}
