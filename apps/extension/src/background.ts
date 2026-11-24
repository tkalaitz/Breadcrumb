/// <reference types="chrome" />
// Clicking the toolbar button opens Breadcrumb's side panel next to the Doc.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
  /* older Chrome: the panel can still be opened from the side panel menu */
});
