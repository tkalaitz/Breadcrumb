/// <reference types="chrome" />
// Clicking the toolbar button opens Breadcrumb's side panel next to the Doc.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
  /* older Chrome: the panel can still be opened from the side panel menu */
});

// Development builds only (npm run dev:chrome): reload when a new build is ready. `npm run build` leaves this out.
if (import.meta.env.MODE === "development") reloadOnRebuild();

/**
 * Asks the dev script (scripts/dev-chrome.mjs) for the build number about once a second.
 * - A new dev run, or a change to the background, the manifest or a script that runs in Docs: reload Breadcrumb,
 *   then reload the open Docs so their page scripts are the new ones.
 * - Only the side panel changed: tell the panel to reload itself, so it stays open.
 */
function reloadOnRebuild(): void {
  const SERVER = "http://127.0.0.1:5199/version";
  const SEEN = "bc:dev:seen";
  const RELOAD_DOCS = "bc:dev:reload-docs";

  void chrome.storage.local.get(RELOAD_DOCS).then(async (stored) => {
    if (!stored[RELOAD_DOCS]) return;
    await chrome.storage.local.remove(RELOAD_DOCS);
    for (const tab of await chrome.tabs.query({ url: "https://docs.google.com/document/*" })) if (tab.id) void chrome.tabs.reload(tab.id);
  });

  // Every second while the dev script answers; every 5 seconds while it doesn't, to keep the console quiet.
  const check = async (): Promise<void> => {
    let now: { run: number; version: number; full: number };
    try {
      now = await (await fetch(SERVER, { cache: "no-store" })).json();
    } catch {
      setTimeout(() => void check(), 5000); // npm run dev:chrome isn't running
      return;
    }
    setTimeout(() => void check(), 1000);
    // Also keeps the worker awake: Chrome counts extension API calls as activity.
    const seen = (await chrome.storage.local.get(SEEN))[SEEN] as { run: number; version: number } | undefined;
    if (seen?.run === now.run && seen.version === now.version) return;
    await chrome.storage.local.set({ [SEEN]: { run: now.run, version: now.version } });
    if (!seen) return; // first contact: this build is the one just loaded
    if (seen.run !== now.run || now.full > seen.version) {
      await chrome.storage.local.set({ [RELOAD_DOCS]: true });
      chrome.runtime.reload();
    } else {
      chrome.runtime.sendMessage({ type: "bc:dev:reload-panel" }).catch(() => {
        /* the panel is closed */
      });
    }
  };
  void check();
}
