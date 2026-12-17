/// <reference types="chrome" />
/**
 * Runs in Google Docs tabs. Two jobs, both local:
 * 1. Answers the side panel's requests for the Doc's revision history, fetching it from docs.google.com
 *    with the page's own session (the same request Docs' version history makes).
 * 2. While the Doc is open, notes real paste, drop and input-method events as hashes, so the panel can tell
 *    a paste from text that merely arrived in one block. The text itself is never stored.
 */
import { findLatestRevision, matchHash, parseRevisionsResponse, parseSignedInUser, type DocsSignal } from "@breadcrumb/gdocs";
import {
  DOC_URL,
  openTimesKey,
  signalsKey,
  type DocInfo,
  type HighlightResult,
  type PageEvent,
  type PanelRequest,
  type Reply,
  type ShareResult,
  type SourcesResult,
  type OpenTimes,
} from "./messages";

const MAX_SIGNALS = 2_000;
const CHUNK_GUARD = 2_000; // never ask Docs for more than this many revisions at once

function currentDoc(): { prefix: string; docId: string } | null {
  const m = location.href.match(DOC_URL);
  return m ? { prefix: m[1]!, docId: m[2]! } : null;
}

async function loadRange(start: number, end: number): Promise<Response> {
  const doc = currentDoc();
  if (!doc) throw new Error("This browser tab does not show a Google Doc.");
  const url = `${doc.prefix}/d/${doc.docId}/revisions/load?id=${doc.docId}&start=${start}&end=${end}`;
  return fetch(url, { credentials: "include" });
}

/** The page's startup data names the signed-in account. Read once; it doesn't change while the page is open. */
let cachedUser: string | null | undefined;
function signedInUser(): string | null {
  if (cachedUser !== undefined) return cachedUser;
  for (const script of document.querySelectorAll("script:not([src])")) {
    const id = parseSignedInUser(script.textContent ?? "");
    if (id) return (cachedUser = id);
  }
  return (cachedUser = null);
}

const exists = async (revision: number) => revision >= 1 && (await loadRange(revision, revision)).ok;

async function handle(req: PanelRequest): Promise<unknown> {
  switch (req.type) {
    case "bc:info": {
      const doc = currentDoc();
      if (!doc) throw new Error("This browser tab does not show a Google Doc.");
      const info: DocInfo = {
        docId: doc.docId,
        title: document.title.replace(/ - Google Docs$/, ""),
        docsTab: new URL(location.href).searchParams.get("tab"),
        signedInUser: signedInUser(),
        // Every Doc has revision 1, so if it can't be read, Google isn't sharing the history with this account.
        access: (await loadRange(1, 1)).ok ? "history" : "no-history",
      };
      return info;
    }
    case "bc:latest":
      return { latest: await findLatestRevision(exists, req.hint) };
    case "bc:highlight":
      return highlight(req);
    case "bc:line":
      toPage({ type: "line", at: req.at });
      return null;
    case "bc:clear":
      toPage({ type: "clear" });
      return null;
    case "bc:sources":
      return colourSources(req);
    case "bc:sources-off":
      toPage({ type: "sources-off" });
      return null;
    case "bc:share":
      return openShare();
    case "bc:range": {
      if (req.end < req.start || req.end - req.start >= CHUNK_GUARD) throw new Error("Breadcrumb asked Google Docs for a part of the edit history that is not valid. Try again.");
      const res = await loadRange(req.start, req.end);
      if (res.status === 401 || res.status === 403) throw new Error("Breadcrumb can read the edit history of a Doc only if you can edit the Doc. Ask the writer to share this Doc with you as an Editor.");
      if (!res.ok) throw new Error(`Google Docs did not send the edit history (error ${res.status}). Check your connection and try again.`);
      return parseRevisionsResponse(await res.text());
    }
  }
}

/**
 * Opens Docs' own Share box, as if the writer clicked Share. Breadcrumb never shares anything itself: the writer types
 * the reviewer's address and chooses their access in Google's box.
 */
function openShare(): ShareResult {
  const box = document.querySelector<HTMLElement>("#docs-titlebar-share-client-button");
  const button =
    box?.querySelector<HTMLElement>('[role="button"]') ?? document.querySelector<HTMLElement>('[role="button"][aria-label="Share"]');
  let summary: string | null = null;
  try {
    // Docs keeps who can open the Doc on the Share button, as JSON. Undocumented, so only a nice-to-have.
    const state = JSON.parse(box?.getAttribute("vsjson") ?? "null") as { summary?: unknown } | null;
    if (typeof state?.summary === "string" && state.summary) summary = state.summary;
  } catch {
    /* no summary */
  }
  if (!button) return { opened: false, summary };
  const r = button.getBoundingClientRect();
  const at: MouseEventInit = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
  // Docs' buttons answer to the whole press, not only to "click".
  for (const type of ["mouseover", "mousedown", "mouseup", "click"]) button.dispatchEvent(new MouseEvent(type, at));
  return { opened: true, summary };
}

// ---------------------------------------------------------------------------
// Pointing at passages: painted.ts runs in the page itself and does the finding and drawing.
// ---------------------------------------------------------------------------

let nextId = 1;
const waiting = new Map<number, (r: HighlightResult) => void>();

function toPage(req: object): void {
  window.postMessage({ __bc: "request", req }, location.origin);
}

function highlight(req: Extract<PanelRequest, { type: "bc:highlight" }>): Promise<HighlightResult> {
  if (document.documentElement.dataset.breadcrumbPainted !== "1") return Promise.resolve({ found: false, reason: "reload" });
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    toPage({ ...req, type: "highlight", id });
    // Searching a long Doc scrolls through it a screen at a time; give up well before the panel would.
    setTimeout(() => waiting.delete(id) && resolve({ found: false, reason: "missing" }), 12_000);
  });
}

function colourSources(req: Extract<PanelRequest, { type: "bc:sources" }>): SourcesResult {
  if (document.documentElement.dataset.breadcrumbPainted !== "1") return { shown: false, reason: "reload" };
  toPage({ type: "sources", docsTab: req.docsTab, text: req.text, parts: req.parts });
  // "t.0" is the first Docs tab, which a URL without ?tab= also shows.
  const shown = new URL(location.href).searchParams.get("tab") ?? "t.0";
  if (req.docsTab && req.docsTab !== shown) return { shown: false, reason: "other-tab" };
  return { shown: true };
}

window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data) return;
  if (e.data.__bc === "result") {
    const resolve = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    resolve?.({ found: Boolean(e.data.found), ...(e.data.reason ? { reason: e.data.reason } : {}) });
  } else if (e.data.__bc === "event" && e.data.type === "cleared") {
    const event: PageEvent = { type: "bc:cleared" };
    chrome.runtime.sendMessage(event).catch(() => {
      /* the panel is closed */
    });
  }
});

chrome.runtime.onMessage.addListener((req: PanelRequest, sender, sendResponse: (r: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(req).then(
    (value) => sendResponse({ ok: true, value }),
    (err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
  );
  return true; // respond asynchronously
});

// ---------------------------------------------------------------------------
// Live signals
// ---------------------------------------------------------------------------

/** Saves run one after another, so two quick pastes can't both read the old list and lose one of the two. */
let saving: Promise<void> = Promise.resolve();

function record(kind: DocsSignal["kind"], text: string): Promise<void> {
  const doc = currentDoc();
  if (!doc || text.length <= 10) return saving; // short inserts are classified as typing anyway
  const signal: DocsSignal = { kind, t: Date.now(), hash: matchHash(text), length: text.length };
  const key = signalsKey(doc.docId);
  saving = saving
    .then(async () => {
      const stored = ((await chrome.storage.local.get(key))[key] as DocsSignal[] | undefined) ?? [];
      stored.push(signal);
      await chrome.storage.local.set({ [key]: stored.slice(-MAX_SIGNALS) });
    })
    .catch(() => {
      /* the extension was updated or removed while this page stayed open */
    });
  return saving;
}

const watched = new WeakSet<Document>();

function watch(doc: Document): void {
  if (watched.has(doc)) return;
  watched.add(doc);
  doc.addEventListener("paste", (e) => void record("paste", e.clipboardData?.getData("text/plain") ?? ""), true);
  doc.addEventListener("drop", (e) => void record("drop", e.dataTransfer?.getData("text/plain") ?? ""), true);
  doc.addEventListener("compositionend", (e) => void record("ime", e.data ?? ""), true);
}

/** Docs routes typing and pasting through a hidden same-origin iframe; watch it (and the page, as a fallback). */
function attach(): void {
  watch(document);
  for (const frame of document.querySelectorAll<HTMLIFrameElement>("iframe.docs-texteventtarget-iframe")) {
    try {
      if (frame.contentDocument) watch(frame.contentDocument);
    } catch {
      /* not same-origin: nothing to watch */
    }
  }
}

if (currentDoc()) {
  attach();
  // Docs changes the page all the time. Look for a new typing frame at most four times a second, not on every change.
  let pending = 0;
  new MutationObserver(() => {
    pending ||= window.setTimeout(() => {
      pending = 0;
      attach();
    }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// ---------------------------------------------------------------------------
// When the Doc is open
// ---------------------------------------------------------------------------

/** How often the page notes that it's still open. Chrome may slow a hidden tab's timers to once a minute. */
const BEAT_MS = 30_000;
/** A gap shorter than this joins two stretches into one: a hidden tab's slower timer, or a quick reload. */
const JOIN_MS = 5 * 60_000;
const MAX_OPEN_TIMES = 2_000;

/** Extends the stretch that ends at the last beat, or starts a new one. Saves run one after another, like signals. */
function beat(): void {
  const doc = currentDoc();
  if (!doc) return;
  const key = openTimesKey(doc.docId);
  const now = Date.now();
  saving = saving
    .then(async () => {
      const stored = ((await chrome.storage.local.get(key))[key] as OpenTimes | undefined) ?? [];
      const last = stored[stored.length - 1];
      if (last && now - last[1] <= JOIN_MS && now >= last[0]) last[1] = now;
      else stored.push([now, now]);
      await chrome.storage.local.set({ [key]: stored.slice(-MAX_OPEN_TIMES) });
    })
    .catch(() => {
      /* the extension was updated or removed while this page stayed open */
    });
}

if (currentDoc()) {
  beat();
  setInterval(beat, BEAT_MS);
  // Leaving the page notes the last moment too.
  addEventListener("pagehide", beat);
}
