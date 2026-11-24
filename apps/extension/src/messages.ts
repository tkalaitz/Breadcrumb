import type { ChangelogEntry, DocsSignal } from "@breadcrumb/gdocs";

/** Messages the side panel sends to the content script in the Google Docs tab. */
export type PanelRequest =
  | { type: "bc:info" }
  | { type: "bc:latest"; hint: number }
  | { type: "bc:range"; start: number; end: number };

export interface DocInfo {
  docId: string;
  title: string;
  /** Docs tab shown in the page (from the URL), if any. */
  docsTab: string | null;
  /** The signed-in account's opaque ID (as used in the revision log), or null if the page doesn't expose it. */
  signedInUser: string | null;
  /** "history": this account can read the edit history (Google requires edit access). */
  access: "history" | "no-history";
}

export type PanelResponse<R extends PanelRequest> = R extends { type: "bc:info" }
  ? DocInfo
  : R extends { type: "bc:latest" }
    ? { latest: number }
    : { changelog: ChangelogEntry[] };

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };

/** Where live signals for a Doc are kept (chrome.storage.local). Hashes only, never text. */
export const signalsKey = (docId: string) => `bc:signals:${docId}`;
export type StoredSignals = DocsSignal[];

/** Matches a Google Docs document URL. Group 1: path prefix (keeps the signed-in account, e.g. /u/1). Group 2: doc ID. */
export const DOC_URL = /^https:\/\/docs\.google\.com(\/document(?:\/u\/\d+)?)\/d\/([a-zA-Z0-9_-]+)/;
