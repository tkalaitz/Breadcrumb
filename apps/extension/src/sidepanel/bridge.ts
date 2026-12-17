/// <reference types="chrome" />
import type { DocsSignal } from "@breadcrumb/gdocs";
import { googleComments, GOOGLE_CLIENT_ID } from "../comments/google";
import type { CommentsService } from "../comments/service";
import { DOC_URL, openTimesKey, signalsKey, type OpenTimes, type PageEvent, type PanelRequest, type PanelResponse, type Reply } from "../messages";

export interface ActiveTab {
  tabId: number;
  /** Doc ID when the tab shows a Google Doc, otherwise null. */
  docId: string | null;
}

/** Everything the side panel needs from the browser. Real Chrome in the extension; a simulated Doc in development. */
export interface Bridge {
  activeTab(): Promise<ActiveTab | null>;
  request<R extends PanelRequest>(tabId: number, req: R): Promise<PanelResponse<R>>;
  signals(docId: string): Promise<DocsSignal[]>;
  /** When the Doc was open in this browser with Breadcrumb running (see openTimesKey). */
  openTimes(docId: string): Promise<OpenTimes>;
  onActiveTabChange(listener: () => void): () => void;
  /** Events from the Doc's page, such as the reader putting a highlight away. */
  onPageEvent(listener: (event: PageEvent) => void): () => void;
  reloadTab(tabId: number): void;
  /** Opens one of the extension's own pages (such as the report) in a new tab. */
  openPage(path: string): void;
  /** Comments saved as Google Docs comments on the Doc. Null when this copy of Breadcrumb has no Google sign-in set up. */
  comments: CommentsService | null;
}

export class NotConnectedError extends Error {
  override name = "NotConnectedError";
}

export const chromeBridge: Bridge = {
  async activeTab() {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id) return null;
    const m = tab.url?.match(DOC_URL);
    return { tabId: tab.id, docId: m ? m[2]! : null };
  },
  async request(tabId, req) {
    let reply: Reply<unknown> | undefined;
    try {
      reply = await chrome.tabs.sendMessage(tabId, req);
    } catch {
      // No content script: the Doc was open before Breadcrumb was installed or updated.
      throw new NotConnectedError("Reload the browser tab of the Doc to connect Breadcrumb.");
    }
    if (!reply) throw new NotConnectedError("Reload the browser tab of the Doc to connect Breadcrumb.");
    if (!reply.ok) throw new Error(reply.error);
    return reply.value as PanelResponse<typeof req>;
  },
  async signals(docId) {
    const key = signalsKey(docId);
    return ((await chrome.storage.local.get(key))[key] as DocsSignal[] | undefined) ?? [];
  },
  async openTimes(docId) {
    const key = openTimesKey(docId);
    return ((await chrome.storage.local.get(key))[key] as OpenTimes | undefined) ?? [];
  },
  onActiveTabChange(listener) {
    const onUpdated = (_id: number, info: { url?: string; status?: string }) => (info.url || info.status === "complete") && listener();
    chrome.tabs.onActivated.addListener(listener);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(listener);
    return () => {
      chrome.tabs.onActivated.removeListener(listener);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(listener);
    };
  },
  onPageEvent(listener) {
    const onMessage = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if (sender.id === chrome.runtime.id && (message as PageEvent | undefined)?.type === "bc:cleared") listener(message as PageEvent);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  },
  reloadTab(tabId) {
    void chrome.tabs.reload(tabId);
  },
  openPage(path) {
    void chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  },
  comments: GOOGLE_CLIENT_ID ? googleComments : null,
};

export const inExtension = typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
