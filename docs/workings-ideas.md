# Ideas borrowed from Workings

## Background

**Breadcrumb** is a Chrome extension that opens in a side panel next to a Google Doc. It reads the Doc's edit history, which Google keeps for every Doc, and shows how the text was written. It shows when the writer worked, how much they wrote at a time, and which text was typed and which appeared all at once. Writers use it to look at their own process. Teachers and other reviewers use it to understand how a piece of writing came together. Breadcrumb doesn't decide whether writing is original, and it doesn't detect AI.

**Workings** is a separate Mac app with a similar goal. It records the writer's screen while they work and then produces a report on how the document was made. On 1 December 2026, we took apart Workings (Beta) 0.9.15 to see which of its ideas would also make sense in Breadcrumb.

This page lists those ideas. Each one fits Breadcrumb's design principles (section 1 of SPEC.md).

## Built

**Replay.** A teacher can play back the writing of a Doc, one edit at a time, like a video. A slider moves through the history, and the text grows and changes as it moves. Orange dots on the slider mark the moments where 40 or more words appeared at once, and clicking a dot jumps to that moment. This was the first idea we built.

## Ideas for later

### 1. Say how much of the writing Breadcrumb actually saw

Breadcrumb can tell that text was pasted only if the extension was running while the writer worked. It can't tell for writing done before the writer installed it, or on a computer without it. In that case, Breadcrumb knows only that a large amount of text appeared at once, not how it got there.

A reader should know this before reading the rest of the report. The report should open with a plain statement, such as: "Breadcrumb was running for 4 of the 11 writing sessions. Pasted text can be identified only in those 4." Workings opens its reports the same way, by saying what it could and couldn't record.

### 2. List what Breadcrumb checked, even when it found nothing

Breadcrumb's panel has a **Questions** section that points out places a teacher might ask the writer about, such as a large chunk of text that appeared all at once. When there's nothing to point out, the section is empty. An empty section is ambiguous: did Breadcrumb check and find nothing, or did it not check at all?

The fix is a short "Checked for" list that always shows. For example: "Checked for: long pastes, large chunks of text added at once, most of the text written in one sitting. None found." Workings does this with lines like "No anomalies."

### 3. Explain, next to each large chunk of text, the ordinary ways it can appear

When a lot of text (say 200 words) appears in a single edit, Breadcrumb labels it **Added all at once**. Usually Breadcrumb can't tell how that text got there. A teacher might assume it was pasted from ChatGPT, but there are many ordinary explanations:

- The writer used voice typing.
- The writer accepted Google's autocomplete (Smart Compose).
- The writer accepted a collaborator's suggested edits.
- The writer moved text from one part of the Doc to another.
- The writer restored an older version of the Doc.
- The writer wrote the text in another app, such as Word or a notes app, and pasted it in.

Teachers won't read the README, so the list has to be in the panel. A short version now appears under the **Where the text came from** bar (4 December 2026). What's left is to show it next to each chunk, in the list of text that wasn't typed and in the questions, where the teacher is looking when the question comes up. Workings shows a similar list next to each block in its reports.

### 4. Describe the writing pattern, without judging it

Two short descriptions, worked out from the edit history:

- **When the writing happened:** in one sitting, or across many sessions over days.
- **How the draft grew:** steadily, a little at a time, or in a few large jumps.

These are facts, and the report should state them as facts. Workings colours these results green or amber and adds lines like "Far less work time than expected." That turns a description into a verdict, and Breadcrumb doesn't give verdicts.

### 5. Show when the writer has hidden part of the record

We plan to let writers mark some writing sessions as private, for example a session of messy brainstorming. When we build that, the report should say so plainly, such as "1 session hidden by the writer," so a reader knows part of the record is missing. Workings keeps a log of every hidden section: what kind of thing was hidden, a note explaining why, and who hid it. Breadcrumb can use the same structure.

## Dropped

**Sealing the exported report.** The idea was to stamp each exported report so that anyone could prove later that it hadn't been altered. Workings does this. We dropped it on 2 December 2026 because it adds nothing for Breadcrumb. A teacher with edit access to the Doc can open Breadcrumb and produce their own report from Google's copy of the edit history. No one can edit that history, and Google records the times. The teacher doesn't have to trust a file the writer sends them.

We might revisit this for information that only the writer's computer has and Google doesn't, such as the writer's comments on their own process and the record of which text was pasted. That information would reach a teacher through the writer, so a stamp could help prove it wasn't changed along the way. The code for this already exists in `packages/protocol` (`seal.ts`, `merkle.ts` and `verify.ts`).

## Not for Breadcrumb

These Workings features conflict with Breadcrumb's permanent rules (section 1 of SPEC.md).

- **Watching the writer's screen and other apps.** Workings can say "this text matches what was on screen in ChatGPT" because it records everything on the screen. Breadcrumb looks only at the Google Doc. It doesn't watch other websites or apps.
- **AI scores.** Workings still has places in its data for an "AI score" and an "AI summary." Breadcrumb doesn't score writing or try to detect AI.
- **Counting keystrokes.** Counting every key press would mean monitoring the writer's whole keyboard, everywhere, not just in the Doc.
