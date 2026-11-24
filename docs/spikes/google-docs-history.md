# Spike: reading Google Docs edit history (2026-11-23)

**Question:** can a browser extension read a Google Doc's full edit history, turn it into Breadcrumb events, and replay it exactly? How much process detail does it carry?

**Answer:** yes. The history is complete, lossless and fast to fetch. But it records *what* changed and *when*, not *how* text entered the document. That limits source labels.

Tested in the signed-in browser on one real document (about 20,000 words across three Docs tabs, 4,079 revisions over six weeks, one author). Everything ran in the page. No document text left the browser, and none is recorded here.

## Endpoint

```
GET /document/d/{docId}/revisions/load?id={docId}&start={first}&end={last}
```

- Authenticated by the signed-in Google session (cookies). Works for anyone with edit access. A student always has edit access to their own Doc.
- Response starts with the XSSI guard `)]}'`. Strip it, then parse the JSON `{ changelog, chunkedSnapshot }`.
- `chunkedSnapshot` is Google's server-side state of the document *before* revision `start`, expressed as commands.
- **Latest revision:** no direct endpoint found (`/revisions/tiles` returned 400 with the parameters tried). A binary search over `start=n&end=n` (200 vs error) finds it in about 25 requests.
- **Speed:** all 4,079 revisions in 9 requests of 500, about 2.5 s.
- **Plain-text export** (`/export?format=txt`) redirects to another Google domain and can't be fetched from the page. An extension with host permissions could fetch it.
- **Undocumented:** Google can change it without notice. Draftback and Process Feedback depend on the same endpoint.

## Format

Each changelog entry: `[command, timestampMs, userId, revision, sessionId, sessionSeq, …]`. Timestamps come from Google's servers, not the writer's clock.

| Command | Meaning | Text effect |
|---|---|---|
| `is` `{ibi, s}` | insert string `s` at 1-based index `ibi` | `pos = ibi - 1` |
| `ds` `{si, ei}` | delete 1-based inclusive range | `pos = si - 1`, `del = ei - si + 1` |
| `mlti` `{mts: [...]}` | several commands, applied in order | recurse |
| `nm` `{nmr: ["ksm", tabId], nmc}` | route `nmc` to a Docs tab | recurse with that tab |
| `as` | apply style | none |
| `ae` / `ue` / `de` / `te` | add / update / delete / tether an entity (links, objects, anchors) | none |
| `mkch`, `ac`, `mch`, `ucp` | create, add, move, rename tabs | none (new tab starts empty) |
| `null` | no-op | none |

- **Tabs:** edits made before a Doc had tabs are unwrapped and belong to the original tab. Later edits are wrapped in `nm` with the tab ID. Each tab is an independent text with its own indices.
- **Special characters in the text:** `\u000b` soft line break, `\u0010`/`\u0011` table start/end, `\u0012` row, `\u001c` cell.

## Results

| Check | Result |
|---|---|
| Replay all 4,079 revisions | 0 out-of-range edits |
| Replay through revision 4,078 vs Google's own snapshot at 4,079 | **byte-identical** in all three tabs |
| Revisions that change text | 4,010 |
| Authors | 1 (per-revision user IDs would show co-authors) |
| Sessions (Breadcrumb's 10-minute rule) | 44 (Google's own session IDs: 30) |
| Median gap between revisions while writing | 369 ms |

Inserted characters per revision:

| 1 | 2–5 | 6–20 | 21–100 | 101–1,000 | >1,000 |
|---|---|---|---|---|---|
| 1,105 | 2,057 | 174 | 28 | 75 | 31 |

**Typing is batched.** Google groups keystrokes into revisions of 1–5 characters about every 370 ms. "One event = one keystroke" doesn't hold, so Docs batches can't be labeled with the editor's rule (multi-character = burst). They need their own rule: small batches arriving in a steady stream count as typing.

**Moved text is detectable.** Some large insertions matched text already in the document, so cut-and-paste or copying within the Doc can be identified from content alone.

**What the log can't tell apart.** Every large insertion looks the same: a paste, Docs voice typing, Smart Compose, Gemini in Docs, accepted suggestions, undo of a large deletion, or replacing the whole draft with a revised copy. There's no marker for any of these. In this document about 95–100% of the final text in each tab arrived in insertions of more than 100 characters, many of them replacing most of a tab at once. That is consistent with a common research workflow (drafting elsewhere and bringing revised versions in). It also shows exactly how a naive tool would mislabel an honest writer.

## Implications for Breadcrumb

1. **Labels must stay neutral.** From the log alone, a large insertion is "added in one block", never "pasted". This follows the rule we already have: no paste label without an observed paste event.
2. **Live capture adds what history can't.** While the extension is open in the Docs tab, it should watch for real paste, drop and composition events and tag the matching revisions. Retroactive history gives timing and shape; live capture gives sources.
3. **Annotations are essential.** Writers who draft in Overleaf, Word or notes apps need an easy way to say so ("Drafted in Overleaf, pasted in revised versions"). Supporting other surfaces (Word add-in, Git/Overleaf) matters for the same reason.
4. **The protocol needs tabs.** Events need a document-part ID (the Docs tab), or each tab becomes its own sealed text. To decide.
5. **Instructors can independently re-check.** An instructor with edit access could re-fetch the history from Google and compare it with a submitted bundle. That's stronger than a self-signed record.

## Not yet tested
- Granularity of Drive API version history (what an add-on without the extension would see). This needs an Apps Script project in a test account.
- Docs voice typing and Smart Compose: how they appear in the log (expected: as ordinary multi-character insertions).
- Docs with collaborators and suggestion mode.
