/// <reference types="chrome" />
import type { DocsSignal } from "@breadcrumb/gdocs";
import { DOC_URL, signalsKey, type PanelRequest, type PanelResponse, type Reply } from "../messages";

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
  onActiveTabChange(listener: () => void): () => void;
  reloadTab(tabId: number): void;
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
  reloadTab(tabId) {
    void chrome.tabs.reload(tabId);
  },
};

export const inExtension = typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
