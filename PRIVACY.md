# Breadcrumb privacy policy

Last updated: 17 December 2026

Breadcrumb is a Chrome extension that shows how a Google Doc was written. It reads the Doc's edit history and shows it in a side panel next to the Doc. This page says what Breadcrumb reads, what it keeps and where it keeps it.

**In short:** Breadcrumb has no server of its own. It sends nothing to its maker or to anyone else. It talks only to Google, with your own Google account, to read the edit history of the Doc that you have open. Everything it keeps stays in your browser.

## What Breadcrumb reads

- **The edit history of the Doc that is open.** Breadcrumb asks Google Docs for the Doc's edit history, the same history that **Version history** in Google Docs shows. It uses your own signed-in Google account. Google shares a Doc's edit history only with people who can edit the Doc, so Breadcrumb can read only Docs that you can already edit.
- **The text on the screen, to point at passages.** When you click an item in the panel, Breadcrumb finds the passage on the Doc's page, highlights it and scrolls to it. When you turn on **Colour the whole Doc**, it does the same for every passage that wasn't typed. It reads the text that Google Docs has drawn on the screen, and it keeps that text only in the page's memory while the page is open. It never stores or sends it.
- **Your account's ID on the Doc's page.** Breadcrumb reads the ID that Google Docs gives the signed-in account, so it can label your own edits as "You".

## What Breadcrumb notes while a Doc is open

- **Pastes, drops and input-method events.** For each one, Breadcrumb notes its kind, its time, its length and a fingerprint (a hash) of the text. It never keeps the text itself. These notes let Breadcrumb label text as **Pasted from elsewhere** on the computer where the paste happened.
- **When the Doc is open.** Breadcrumb notes the times when the Doc is open in this browser. These notes let it say in how many writing sessions it was running.

## What Breadcrumb keeps, and for how long

Everything is kept in your browser, on your computer:

- **A copy of each Doc's edit history**, converted for the panel, so that it needs to read only new edits next time. The copy includes the Doc's text. It's deleted 14 days after you last open the Doc, or right away when you click **Forget it now** at the foot of the panel.
- **Your comments**: the explanations that you add to a paste, a passage or a session. They stay until you delete them.
- **The notes on pastes and on when the Doc was open**, as described above. They stay until you remove Breadcrumb.

When you remove Breadcrumb from Chrome, Chrome deletes everything that Breadcrumb stored.

## What Breadcrumb shares

Nothing, by itself. Breadcrumb doesn't send any data to its maker or to any server other than Google's, and it doesn't share or sell data. The only exceptions are things you choose to do:

- **Export report** makes a PDF on your computer. You decide whether to send it to anyone.
- **Invite a reviewer** opens the Share box in Google Docs. You type the address and click Send there. Breadcrumb doesn't share the Doc itself.

## Permissions that Chrome asks you to allow

| Permission | What Breadcrumb uses it for |
| --- | --- |
| Side panel | To show the panel next to the Doc. |
| Storage | To keep the copies, comments and notes described above, in your browser. |
| Access to `docs.google.com/document` | To read the Doc's edit history from Google Docs, to note pastes while the Doc is open, and to highlight passages in the Doc. Breadcrumb doesn't run on any other site. |

## Google sign-in for shared comments (not in every version)

Some versions of Breadcrumb can share your comments as comments in the Google Doc, after you connect your Google account. The version in the Chrome Web Store doesn't have this: its comments stay in your browser. A version with it asks for one more permission, signing in with Google, and asks Google for access to your Google Drive files, because Google has no narrower permission for comments. Breadcrumb uses that access only to add, read and change its own comments on the Doc that is open. Click **Disconnect** to take the access back.

## Children

Breadcrumb isn't directed at children under 13, and it doesn't knowingly collect anything from them.

## Changes and questions

If this policy changes, the date at the top changes too. To ask a question, open an issue at <https://github.com/tkalaitz/Breadcrumb/issues>.
