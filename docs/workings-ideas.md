# Ideas from Workings

Notes from taking apart Workings (Beta) 0.9.15, a macOS app that records how a document was made from screen captures (2026-12-01). Each idea below fits Breadcrumb's design principles (SPEC §1). The text replay scrubber was built first; the rest are saved for later.

## Later

1. **Say what the record covers.** Workings' report opens with what was and wasn't recorded ("Input Monitoring was off throughout, so…"). Breadcrumb can tell a paste from a block only while the Doc was open with Breadcrumb running. Say so with numbers: "Breadcrumb was running for 4 of 11 sessions. Pastes can be identified only in those." The live signals already carry timestamps.
2. **A "Checked for" list.** Workings lists what it looked for even when it found nothing ("No anomalies"). Add one under Questions, so an empty section reads as checked, not as missing.
3. **"What can add text in one block," beside each block.** Workings lists the causes next to the block: voice dictation, autocomplete, accepting tracked changes, moving text, restoring a version, a collaborator, a paste from another document or an AI chat. Breadcrumb's README has this list; show it where the reader needs it.
4. **Seal the exported report.** `packages/protocol` already has `seal.ts`, `merkle.ts` and `verify.ts`, unused by the extension. Hash the converted history and stamp the hash with OpenTimestamps' public calendars (Workings anchors daily seals in Bitcoin this way). Only a hash leaves the computer, but "Your data" in the README must say so.
5. **Spread and growth, as statements.** "Activity spread" (one burst or many stretches) and "Content evolution" (grew gradually or in blocks), computed from the revision log. Without Workings' green and amber colours or lines like "Far less work time than expected": those are verdicts.
6. **A record of redactions.** Workings logs each redact and unredact with a category, a note and who did it. Use the same shape for the planned private-session redaction, so a reviewer sees "1 session hidden by the writer".

## Not for Breadcrumb

These conflict with SPEC §1's permanent non-goals.

- **Screenshots and reading other apps.** Workings' "matched AI" works because it reads every app's screen. In Breadcrumb, that would mean a content script on every site: off-document monitoring.
- **AI app lists or scores.** Workings' `reports` table still has `ai_score` and `ai_summary` columns.
- **Counting key presses.** That needs a system-wide input tap.
