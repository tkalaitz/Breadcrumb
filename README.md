# Breadcrumb

<img src="docs/images/panel.png" width="300" align="right" alt="The Breadcrumb side panel: a summary of how a Doc was written, and a chart of its word count over time.">

Breadcrumb is a Chrome extension that helps reveal textual provenance by exposing the writing process for a given Google Doc. It displays when the writer worked, how much they wrote at a time, and whether the text was typed or pasted. It opens in a side panel next to the Doc.

Writers use it to see their own process and to preemptively explain any questionable "pastes." Teachers and other reviewers use it to understand the writer's process.

Breadcrumb reports facts from the Doc's edit history and marks places to ask about. It doesn't determine whether text is original, and it doesn't detect AI.

**[Download the latest version](https://github.com/tkalaitz/Breadcrumb/releases/latest)**

<br clear="right">

## Before you begin

Make sure that you have the following:

- Chrome on a desktop or laptop computer, version 116 or later. Breadcrumb doesn't work on phones or in other browsers.
- A Google account that is signed in to Google Docs in Chrome.
- Edit access to the Doc that you want to look at. Google shares a Doc's edit history only with people who can edit it.

## Download Breadcrumb

1. Go to [the latest release](https://github.com/tkalaitz/Breadcrumb/releases/latest).
2. Under **Assets**, click the zip file named **Breadcrumb** with a version number, such as **Breadcrumb-0.2.0.zip**. Your browser saves the file, usually in your Downloads folder.

Don't download **Source code (zip)**. That file has the code of Breadcrumb, not the extension.

## Install Breadcrumb

Breadcrumb isn't in the Chrome Web Store, so you install it from the zip file in developer mode. It takes about a minute.

1. In your Downloads folder, unzip the file. It contains a **Breadcrumb** folder and a short file, **How to install.txt**, with these same steps.
2. Move the **Breadcrumb** folder to a place where it can stay, such as your Documents folder. Chrome loads the extension from this folder each time you open Chrome, so don't delete or rename the folder.
3. In Chrome, go to `chrome://extensions`.
4. At the top right of the page, turn on **Developer mode**.
5. Click **Load unpacked**, and then select the **Breadcrumb** folder. A card for **Breadcrumb for Google Docs** appears on the page.
6. Optional: To keep Breadcrumb in the toolbar, click **Extensions** (the puzzle-piece icon), and then click **Pin** next to **Breadcrumb for Google Docs**.

Chrome might show a notice about extensions in developer mode. This notice is normal for extensions that don't come from the Chrome Web Store.

## Open Breadcrumb on a Doc

1. Open a Google Doc that you can edit. A Doc that you wrote over a few days shows the most.
2. In the Chrome toolbar, click **Breadcrumb**. The side panel opens next to the Doc.
3. Wait while Breadcrumb reads the Doc's edit history. For a long Doc, the first read can take a minute. After that, Breadcrumb reads only the new edits.

The first time that you open Breadcrumb, a short tour points at each part of the panel. To see the tour again, click **?** at the top of the panel.

If the panel says that you need edit access, ask the Doc's owner to share the Doc with you as an Editor.

### Writers and reviewers see the same panel

Everyone who can edit the Doc sees the same panel, from the same edit history. Two things depend on the computer:

- **Pastes.** Breadcrumb labels text **Pasted from elsewhere** only when it saw the paste on this computer while the Doc was open. Other computers show the same text as **Added all at once**.
- **Comments.** Anyone can add a comment to a paste, a chunk of text, or a session to explain it. For example: "These are my own notes from another file." To share comments, click **Connect Google account** under the title of the Doc, and choose the account that you use in the Doc. Breadcrumb then adds your comments to the Doc's comments in Google Docs. The writer and the reviewers see the same comments in Breadcrumb, in the Doc's comments, and in the exported report. Replies written in Google Docs appear in the report. Until you connect, comments stay in the browser where you wrote them. (Sharing comments isn't in the download on GitHub yet. In that version, **Connect Google account** doesn't appear, and comments stay in the browser.)

### Invite a reviewer

A reviewer needs Editor access to the Doc, because Google shows the edit history only to editors. Editors can also change the Doc.

1. Click **Invite a reviewer** under the title of the Doc. Breadcrumb opens the Share box of the Doc.
2. Type the email address of your reviewer.
3. Set their access to **Editor**.
4. Click **Send**.

Your reviewer then installs Breadcrumb and opens the Doc. Breadcrumb shows them the same edit history. Breadcrumb never shares anything itself: you choose who gets access in the Share box of Google Docs.

## What the panel shows

The panel opens with what a reader needs first. The details sit below, under **More detail**, closed until you click them.

| Part | What it shows |
| --- | --- |
| Summary | A few sentences on when the Doc was written, in how many sittings, and how the text got into the Doc. Under them, a line says in how many of the writing sessions Breadcrumb was running on this computer. Breadcrumb can label text **Pasted from elsewhere** only in those sessions. |
| Questions for the writer | Places where the edit history shows what happened, but not why, such as a long paste. Only the writer can answer them. A question about many passages lists them when you click **Show the passages**. The card always shows, with a list of what Breadcrumb checks for, so "None found" means it checked. |
| Where the text came from | The share of the text that the writer typed, pasted, or added all at once. Point at a label to see what it means. |
| Word count over time | A line chart of the number of words in the draft. Gradual rises indicate typed text. Spikes indicate pasted chunks of text. Dips indicate large deletions. A date under the chart marks the first session of that day. |
| Who wrote this | Each account's share of the added text. Appears only when more than one account edited the Doc. |

Under **More detail**:

| Part | What it shows |
| --- | --- |
| Section by section | One bar for each section, with the writing time spent on it, most time first. A bar's length is the section's length, and its colors show where its text came from. A Doc with fewer than two headings shows paragraphs instead. The title, a table of contents, and a heading with no text under it show as thin bars. Breadcrumb finds titles and headings from the paragraph styles in Google Docs, such as **Title** and **Heading 1**. Writing time counts only time spent typing, pasting or deleting, not reading or thinking. Text that was moved counts where it is now. A last row shows the time spent on text that was later deleted. |
| Replay | The draft played back one edit at a time, around the place being written. The newest text is marked in the colors below. Drag the slider or click **Play**. An orange dot on the slider marks each moment when 40 or more words appeared at once: click it to go there. To read the whole draft at that moment, click **Open full draft**. A line on the word-count chart marks the same moment. |
| Text that wasn't typed | Each chunk of text that appeared in a single edit (a paste, a move inside the Doc, or text added all at once), with its size in words, in two groups: **Not changed since**, and **Changed or deleted since**. **Still in Doc** is how much of the chunk the writer kept. In the second group, each row tells what is in the Doc now: the revised text, what the writer wrote in place of deleted text, or nothing. |
| Sessions | The characters added and deleted on each day, and the list of writing sessions. A session is one sitting: a break of 10 minutes or more starts a new one. |

| Color | Meaning |
| --- | --- |
| Mint | Text that the writer typed. |
| Yellow | Text that appeared all at once. Solid yellow is text that Breadcrumb saw pasted. Pale yellow is text whose origin Breadcrumb doesn't know. |
| Orange | A question to ask, or a place in the replay to ask about. |

Click a question, a passage under a question, a bar in **Section by section**, or a row in **Text that wasn't typed** to highlight that passage in the Doc. A line in the same color connects the panel to the passage. A section from the bars is highlighted in the bar's colors, so you can see which of its text was typed and which appeared all at once. To mark all the text that wasn't typed at once, turn on **Colour the whole Doc** under **Where the text came from**. Typed text stays plain, and each other piece gets its color with an underline: solid for a paste, dashed for text added all at once, dotted for the rest. To save the whole analysis as a PDF, click **Export report**. The report ends with the Doc's whole text, with each piece that wasn't typed marked in its color: typed text stays plain.

### What Breadcrumb can't tell

- The edit history records what changed and when, but not where text came from. When a large chunk of text appears in a single edit, it can be a paste, voice typing, Smart Compose, an accepted suggestion, or text written in another app. Breadcrumb labels all of these **Added all at once**.
- Breadcrumb labels text **Pasted from elsewhere** only when it saw the paste on this computer while the Doc was open. Other computers, such as a reviewer's, show the same text as **Added all at once**.
- Breadcrumb reads an internal Google Docs feature that Google doesn't document. If Google changes it, Breadcrumb can stop working until it's updated.

## Your data

Breadcrumb sends no data to any server except Google's, and it has no server of its own.

- **What it reads:** the edit history of the Doc that is open, from Google Docs, with your own Google account. It can see only Docs that you can already edit.
- **What it adds to Google Docs, if you connect your Google account (not yet possible in the download on GitHub):** your comments, as comments on the Doc. Everyone who can see the Doc's comments can read them. Breadcrumb reads only the comments that it added, and changes only the ones that you wrote. Google asks for access to your Google Drive files because it has no narrower permission for comments. Breadcrumb uses that access only for the Doc's comments. To take the access back, click **Disconnect**.
- **What it keeps:** a copy of each Doc's converted history and of its Breadcrumb comments, and any comments that you wrote before you connected, stored in this browser on this computer. The copies stay for 14 days after you last open the Doc. To delete them sooner, click **Forget it now** at the bottom of the panel. Comments that are only in this browser stay until you delete them.
- **What it notes while a Doc is open:** pastes, drops, and input-method events, kept as fingerprints of the text, never the text itself, and the times when the Doc was open. These notes let Breadcrumb on that computer label a paste as **Pasted from elsewhere**, and say in how many writing sessions it was running.
- **What Chrome asks you to allow:** the side panel, storage in the browser, access to pages on `docs.google.com/document`, and signing in with Google (for comments).

When you remove Breadcrumb, Chrome deletes everything that it stored.

## Update or remove Breadcrumb

Breadcrumb doesn't update itself. Each new version is a new release on GitHub, with a higher number in its file name. To install a new version:

1. Download the new zip from [the latest release](https://github.com/tkalaitz/Breadcrumb/releases/latest).
2. Delete the old **Breadcrumb** folder.
3. Unzip the new version, and put its **Breadcrumb** folder in the same place.
4. In Chrome, go to `chrome://extensions`.
5. On the **Breadcrumb for Google Docs** card, click the reload arrow.
6. Reload the Google Docs tabs that are open.

A new version can read the whole edit history of a Doc again the first time that you open the Doc, so this first read can take a minute.

To remove Breadcrumb, go to `chrome://extensions`, and then click **Remove** on the **Breadcrumb for Google Docs** card. Chrome deletes the data that Breadcrumb stored.

## For developers

For the code, how to build and test it, and how to publish a release, see [DEVELOPING.md](DEVELOPING.md).

## License

Copyright (c) 2026 TJ Kalaitzidis. All rights reserved. You may read this code on GitHub, but you may not use, copy, change or share it without written permission. See [LICENSE](LICENSE).
