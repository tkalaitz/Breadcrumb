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
