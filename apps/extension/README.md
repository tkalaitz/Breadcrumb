# Breadcrumb for Google Docs (Chrome extension)

Shows how the Google Doc in the current tab was written, in Chrome's side panel: a short summary, where the text came from (with a map of where it sits in the Doc), pasted text (and whether the writer left it unedited or revised it), writing by day, and how the draft grew. Clicking a question, a paragraph or a paste highlights it in the Doc. Writers can add a comment to any paste, block or session. **Export report** (top of the panel, in both views) opens the whole analysis as printable pages; choose “Save as PDF” in the print dialog.

The first time a Doc is analyzed, a short tour points at each part of the panel, once for the writer's view and once for the reviewer's. **?** in the header plays it again. To see it again from the start in the dev page, add `?tour` to the URL.

## Load it in Chrome

1. Build it:
   ```bash
   npm run build
   ```
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose `apps/extension/dist`.
4. Open a Google Doc you can edit. If it was already open, reload it.
5. Click the Breadcrumb button in the toolbar (pin it from the puzzle-piece menu). The side panel opens next to the Doc.

## While you work on it

There's no need to remove and reinstall the extension after a change. Either:

- **Reload by hand:** run `npm run build`, click the reload icon on Breadcrumb's card in `chrome://extensions`, then reload the Doc.
- **Or let it reload itself:**
  ```bash
  npm run dev:chrome
  ```
  This builds `dist/` for development and rebuilds it on every save. The first time, reload Breadcrumb once by hand in `chrome://extensions` (the build Chrome has loaded doesn't have the reloader yet). After that, saving a file reloads it for you:
  - a change to the side panel reloads just the panel, which stays open;
  - a change to anything else (the background worker, the manifest, or a script that runs in Docs) reloads Breadcrumb and then the open Google Docs tabs. Chrome may close the side panel; click the toolbar button to open it again.

  The development build is named "Breadcrumb for Google Docs (dev)" and asks a small server that `dev:chrome` runs on your computer (127.0.0.1:5199) for the build number. `npm run build` leaves all of this out. Run it before you share or publish the extension.

## Share it

```bash
npm run package
```

This builds the release version and zips it with `INSTALL.txt` (as "How to install.txt") into `release/Breadcrumb-<version>.zip`. It also makes `release/Breadcrumb-<version>-webstore.zip`, with `manifest.json` at the root, for the Chrome Web Store. To share it, attach the zip to a GitHub release (`gh release create v<version> release/Breadcrumb-<version>.zip`); the repository README links to the latest one. The version comes from `public/manifest.json`; raise it for each copy you share, so people can tell copies apart. It doesn't touch `dist/`, so a running `dev:chrome` carries on. People install the zip with **Load unpacked** in Chrome's developer mode.

## Writers and reviewers

Breadcrumb uses Google Docs sharing as its permission system. Google only shares a Doc's edit history with people who can **edit** it, so:

- **The writer** (whoever wrote most of the text, or at least 20% of it) sees **Summary**, can add comments to pastes, blocks and sessions, and is told plainly that anyone with edit access can see the same view.
- **To invite a reviewer,** the writer clicks **Invite a reviewer** under the Doc's title. Breadcrumb opens the Doc's own Share box and says to give the reviewer **Editor** access, because Google shows the edit history only to editors. Breadcrumb never shares anything itself: the writer types the address and clicks Send in Google's box.
- **A reviewer** with edit access (say, an instructor the student shared the Doc with as an Editor) sees **Summary**: the same data, read-only. It's marked *From Google Docs*, because the history comes from Google's servers rather than the writer's computer. There's also a "Who wrote this" breakdown when more than one account edited the tab.
- **Someone with comment or view access** gets a screen explaining that the writer needs to share the Doc with them as an Editor.

The signed-in account is identified from the Docs page's startup data (`ogi`, the same opaque ID the revision log uses). If it can't be found, the panel falls back to the writer's view.

Because this is a guess, the panel has a **View as: Writer / Reviewer** switch. Its ⓘ tip says why Breadcrumb chose what it did ("Breadcrumb chose this view because you added 100% of the text in this tab."). It remembers a manual choice per Doc and tab in this browser, and offers **Use automatic view** to undo it. It changes wording and editing controls only, never the data. It also lets a writer preview exactly what a reviewer sees.

Not shared with reviewers yet: the writer's comments, and the pastes Breadcrumb noticed live on the writer's computer (reviewers see those as "added in one block"). Sharing these is the next step (a Breadcrumb record file in the writer's Google Drive).

To preview both views without Chrome: `npm run dev`, then open `/sidepanel.html`, `/sidepanel.html?as=reviewer`, or `/sidepanel.html?as=no-access`.

## How it works

- **Content script** (`src/content.ts`, runs in Docs tabs): fetches the Doc's revision log from `docs.google.com` with the page's own session, on request from the panel. While the Doc is open it also notes paste, drop and IME events as hashes of the text (never the text) in `chrome.storage.local`.
- **Side panel** (`src/sidepanel/`): converts the log with `@breadcrumb/gdocs`, caches the result in IndexedDB so reopening only fetches new revisions, polls every 8 seconds while open, and renders the shared `ProcessPanel` from `@breadcrumb/ui`. A cached history holds the Doc's text, so it is deleted 14 days after the Doc was last opened (`KEEP_DAYS` in `store.ts`), or at once with **Forget it now** at the foot of the panel. Annotations are stored per Doc and Docs tab, and are never deleted automatically.
- **Permissions:** `sidePanel`, `storage`, and access to `https://docs.google.com/document/*`. Nothing is sent anywhere except the requests Docs itself serves.

## Developing the panel without Chrome

```bash
npm run dev
```

Open http://localhost:5174/sidepanel.html. Outside the extension, the panel runs against a simulated two-tab Doc built from the sample writers.

## Known limits

- Reads Docs' internal revision endpoint, which is undocumented and could change. Format notes: `docs/spikes/google-docs-history.md`.
- History alone can't tell a paste from voice typing, Smart Compose or text drafted elsewhere. Such insertions are labeled "Added in one block". Live signals upgrade them to "Pasted from elsewhere" or "Input method" only when the extension saw the event.
- Edits by collaborators are included in the views, with a per-account breakdown. Accounts other than yours appear as "The writer" or "Account N" (the revision log has IDs, not names).
- No sealing or submission yet (milestone M3).
