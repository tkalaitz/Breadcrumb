# Chrome Web Store listing

What to fill in when you upload Breadcrumb to the Chrome Web Store, as an **Unlisted** item: only people with the link can find and install it. Each heading below matches a part of the Web Store's developer dashboard. Copy the text as it is, or adjust it.

## Package

Upload `release/Breadcrumb-<version>-webstore.zip`, made by `npm run package`. Build it without a Google client ID (no `apps/extension/.env.local`). The package script then leaves out the `identity` permission and blocks network connections from the extension's own pages, and comments stay in the browser.

## Store listing

**Name** (from the manifest): Breadcrumb for Google Docs

**Summary** (from the manifest, 132 characters at most):

> See how a Google Doc was written: when, in how many sittings, and which text was typed, pasted or added all at once.

**Description:**

> Breadcrumb shows how a Google Doc was written. It opens in a side panel next to the Doc and reads the Doc's edit history, the same history that Version history in Google Docs keeps.
>
> It shows:
> • A short summary: when the Doc was written, in how many sittings, and how the text got into it.
> • Questions for the writer: places where the history shows what happened but not why, such as a long passage that appeared all at once.
> • Where the text came from: how much was typed, pasted, or added all at once. Turn on "Colour the whole Doc" to mark every passage that wasn't typed in the Doc itself.
> • Word count over time, writing time for each section, and the writing sessions day by day.
> • A replay of the draft, edit by edit.
> • A printable report, ending with the whole text coloured by where it came from.
>
> Writers use it to see their own process and to explain pastes before anyone asks. Teachers and other reviewers use it to understand how a piece of writing came together. Everyone who can edit the Doc sees the same panel, from the same history.
>
> Breadcrumb describes the writing process. It doesn't decide whether writing is original, and it doesn't detect AI.
>
> Privacy: Breadcrumb has no server. It reads the edit history with your own Google account and keeps everything in your browser. It works only on Docs you can edit, because Google shares the edit history only with editors.
>
> Breadcrumb reads an internal Google Docs feature that Google doesn't document. If Google changes it, Breadcrumb can stop working until it's updated.

**Category:** Education. If it isn't offered, choose the closest productivity or tools category.

**Language:** English

**Icon:** `apps/extension/public/icons/icon-128.png` is already in the package.

**Screenshots:** 1 to 5 images, 1280 × 800 pixels (or 640 × 400). Take them in Chrome with a real Doc and the panel open. Use a sample Doc, not anyone's real writing:
1. The panel next to the Doc: summary, questions and the sources bar.
2. **Colour the whole Doc** turned on.
3. A question clicked, with its passage highlighted in the Doc.
4. The replay.
5. The first page of the exported report.

The dashboard may also ask for a small promo tile, 440 × 280 pixels.

## Privacy practices

**Single purpose:**

> Breadcrumb shows how the Google Doc in the current tab was written, from the Doc's edit history, in a side panel next to the Doc.

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| `sidePanel` | Breadcrumb's whole interface is a side panel that opens next to the Google Doc. |
| `storage` | Keeps, in the browser only: a cached copy of each Doc's converted edit history (deleted 14 days after the Doc was last opened), the user's own comments, fingerprints (hashes, never text) of pastes made in the Doc, and the times the Doc was open. Nothing is sent anywhere. |
| Host permission `https://docs.google.com/document/*` | Reads the open Doc's edit history from Google Docs with the user's own session, notes pastes in the Doc while it is open, and highlights passages in the Doc when the user clicks an item in the panel. Breadcrumb runs on no other site. |

**Remote code:** No. All code is in the package.

**Data usage.** Breadcrumb handles the Doc's text and the user's paste events, but keeps them only in the browser and sends them to no one. The dashboard's definition of "collect" is broad, so tick these to be safe:
- **Website content:** the Doc's text and edit history.
- **User activity:** paste, drop and input-method events in the Doc, and when the Doc was open.

Then tick all three certifications. They are all true:
- The data isn't sold or transferred to third parties, except as described in the privacy policy.
- It isn't used for purposes unrelated to the single purpose.
- It isn't used to determine creditworthiness or for lending.

**Privacy policy URL:** <https://github.com/tkalaitz/Breadcrumb/blob/main/PRIVACY.md>. The address works only once `PRIVACY.md` is on the `main` branch.

## Distribution

**Visibility:** Unlisted. Share the item's Web Store link with the people who should install it. You can make it Public later.

**Regions:** all regions, or only the ones you need.

## After it's approved

- **New extension ID.** The Web Store gives Breadcrumb its own extension ID. Your unpacked copy in developer mode runs side by side with it, and both act on the same Docs. Turn off the unpacked one in `chrome://extensions` when you use the Web Store copy.
- **Data doesn't carry over.** The Web Store copy starts with no cached histories, comments or paste notes. It reads each Doc's history again the first time.
- **Updates.** For a new version, raise the version in `public/manifest.json` and `package.json`, run `npm run package`, and upload the new `-webstore.zip`. Chrome updates installed copies by itself.
- **Google sign-in later.** If you add Google sign-in later, add the Web Store ID's redirect address to the Google sign-in settings (see DEVELOPING.md).
