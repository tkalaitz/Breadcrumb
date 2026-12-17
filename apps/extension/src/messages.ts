import type { ChangelogEntry, DocsSignal } from "@breadcrumb/gdocs";

/** Messages the side panel sends to the content script in the Google Docs tab. */
export type PanelRequest =
  | { type: "bc:info" }
  | { type: "bc:latest"; hint: number }
  | { type: "bc:range"; start: number; end: number }
  | HighlightRequest
  | { type: "bc:line"; at: LineHeight }
  | { type: "bc:clear" }
  | SourcesRequest
  | { type: "bc:sources-off" }
  | { type: "bc:share" };

/**
 * Colour the whole Doc by where its text came from, until "bc:sources-off": the tab's text, and the pieces of it that
 * weren't typed (offsets in `text`). Sent again whenever the text or its sources change.
 */
export interface SourcesRequest {
  type: "bc:sources";
  docsTab: string | null;
  text: string;
  parts: readonly { from: number; to: number; source: "paste-external" | "block" | "annotated" | "other" }[];
}

/** Whether the Doc can be coloured: "reload" and "other-tab" as for a highlight. */
export interface SourcesResult {
  shown: boolean;
  reason?: "other-tab" | "reload";
}

/**
 * Opening Docs' own Share box, for the writer to invite a reviewer. `summary` is who can open the Doc now, as Docs
 * words it ("Private to only me"), when the page says.
 */
export interface ShareResult {
  opened: boolean;
  summary: string | null;
}

/**
 * Where the panel's half of the line meets the page: the height of the panel item.
 * `screenY` is the item's height on the screen, when the panel has learned where it sits from the pointer; the page
 * turns it into its own coordinates the same way. Until both sides know, `fromBottom` (the item's distance from the
 * bottom of the panel) is the fallback, on the assumption that the panel and the page end at the same place.
 * `dpr` is the panel's devicePixelRatio, so a page zoomed differently from the panel still lines up.
 */
export interface LineHeight {
  screenY: number | null;
  fromBottom: number;
  dpr: number;
}

/**
 * Point at a passage in the Doc: scroll to it, highlight it, and draw a line from it to the panel's edge.
 * `from`/`to`/`total` place it in the tab's text, so the page knows roughly where to look.
 */
export interface HighlightRequest {
  type: "bc:highlight";
  quote: string;
  from: number;
  to: number;
  total: number;
  docsTab: string | null;
  at: LineHeight;
  /** "caution" draws it in orange (a question), "paste" in yellow (a paste or block); otherwise mint. */
  tone?: "caution" | "paste";
  /**
   * Pieces of the passage to paint each in its own colour, by where the text came from (typed, pasted, …), as the
   * map's bars do. Offsets are within `quote`. Without them the passage is painted in one colour.
   */
  parts?: readonly { from: number; to: number; source: "typed" | "paste-external" | "block" | "annotated" | "other" }[];
  /** Snippets of the tab's text with their offsets, so the page can tell where it is and scroll straight there. */
  landmarks?: readonly { key: string; at: number }[];
}

export interface HighlightResult {
  found: boolean;
  /**
   * "other-tab": the Doc shows a different Docs tab. "missing": the passage isn't in the Doc as written now.
   * "reload": the Doc was opened before Breadcrumb was installed or updated, so it can't point at text yet.
   * "superseded": a newer request, or a click or Escape in the Doc, stopped the search before it finished.
   */
  reason?: "other-tab" | "missing" | "reload" | "superseded";
}

/** Messages the content script sends to the side panel. */
export type PageEvent = { type: "bc:cleared" };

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
    : R extends { type: "bc:highlight" }
      ? HighlightResult
      : R extends { type: "bc:share" }
        ? ShareResult
        : R extends { type: "bc:sources" }
          ? SourcesResult
        : R extends { type: "bc:line" } | { type: "bc:clear" } | { type: "bc:sources-off" }
          ? null
          : { changelog: ChangelogEntry[] };

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };

/** Where live signals for a Doc are kept (chrome.storage.local). Hashes only, never text. */
export const signalsKey = (docId: string) => `bc:signals:${docId}`;

/**
 * When a Doc was open in this browser with Breadcrumb running, as [from, to] times (ms). Times only, never text. The
 * panel uses them to say how many writing sessions Breadcrumb saw, since only those can have pastes labelled.
 */
export const openTimesKey = (docId: string) => `bc:open:${docId}`;
export type OpenTimes = [number, number][];
export type StoredSignals = DocsSignal[];

/** Matches a Google Docs document URL. Group 1: path prefix (keeps the signed-in account, e.g. /u/1). Group 2: doc ID. */
export const DOC_URL = /^https:\/\/docs\.google\.com(\/document(?:\/u\/\d+)?)\/d\/([a-zA-Z0-9_-]+)/;
