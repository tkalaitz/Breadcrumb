# Breadcrumb and Grammarly Authorship

## Background

**Grammarly Authorship** is the closest product to Breadcrumb. It records how a document is written in Google Docs or Word: what was typed, what was pasted and from where, and what came from AI tools. The writer can then share a report with a teacher. Grammarly launched it in 2024 and has added to it every few months since. Grammarly now belongs to Superhuman, but Authorship keeps the Grammarly name.

On 17 December 2026 we reviewed Authorship's features from Grammarly's own support pages, product pages and blog, and from independent reviews (Plagiarism Today, TechLearning, TechCrunch). This page compares Authorship with Breadcrumb 0.2 and suggests which of its ideas to borrow. Like [workings-ideas.md](workings-ideas.md), it checks each idea against Breadcrumb's design principles (section 1 of SPEC.md).

Some details could not be checked, and the sources don't confirm them. They are marked *(unverified)*.

## How the two work

Authorship works by watching. The Grammarly extension or app must be running, and tracking must be turned on **before** the writer starts. It notes each keystroke and each paste as it happens. The extension can see the web pages that the writer copies from, so it can name the source of a paste, such as Wikipedia or ChatGPT. Text written before tracking was on, or pasted from another app, shows as **Unknown**.

Breadcrumb works by reading. It reads the edit history that Google already keeps for every Doc, so it covers the whole history, including writing done before anyone installed it. Its weakness is the mirror image: Google's history doesn't say where text came from. Breadcrumb can label text **Pasted from elsewhere** only if it saw the paste on that computer. Otherwise it says **Added all at once**.

Each design has a different blind spot. Authorship can't see what happened before tracking was on. Breadcrumb can see everything that happened, but can't name a source.

## Feature by feature

| Feature | Grammarly Authorship | Breadcrumb 0.2 |
| --- | --- | --- |
| Where it works | Google Docs (Chrome, Edge, Firefox), Word (Windows, Mac, online), Grammarly's own editor, Canvas, Blackboard | Google Docs in Chrome |
| Install | Chrome Web Store, one click. Grammarly account required (free) | Zip file, developer mode. No account |
| Writing done before install | Not covered: shows as Unknown | Covered: the whole edit history |
| Must be turned on first | Yes, per Doc or "start automatically" (on by default only in Grammarly's own editor) | No |
| Typed vs pasted | Yes | Yes, but "pasted" only on the computer that saw the paste |
| Names the source of a paste | Yes: the website or AI tool, with a ready-made citation (paid plans) | No. The writer can explain a paste in a comment |
| AI-generated text | Labels text from AI tools it recognizes, and AI rewrites inside Grammarly. Records prompts given to AI tools | No. Permanent non-goal |
| AI and plagiarism detection in the report | Yes, on paid and Education plans | No. Permanent non-goal |
| Grammar fixes | Counted as typed, labelled "Edited" | Not separated (Docs' history doesn't record them) |
| Headline split | Circle graph: typed / copied / unknown | **Where the text came from** bar |
| Full text coloured by source | Yes, sentence by sentence. This is the main view of the report | Yes, since 17 December 2026: in the exported report, and in the Doc with the **Colour the whole Doc** switch |
| Replay | Yes, with markers for key moments. Speed controls *(unverified)* | Yes, with dots at big jumps and the full draft at any moment. One fixed speed |
| Time spent and sessions | Yes (10-minute break starts a new session, same as Breadcrumb) | Yes, plus time per section, writing by day and a word-count chart |
| Questions to ask | No | **Questions for the writer**, with a "Checked for" list |
| Points at the passage in the Doc | No | Yes, with a line from the panel to the passage |
| Several authors | Not described | **Who wrote this** breakdown |
| Writer's explanations | No *(none found)* | Comments on any paste, chunk or session, shared as Google Docs comments |
| How a reviewer sees it | The writer shares a link. The reviewer doesn't seem to need an account *(unverified)* | The reviewer needs Editor access and Breadcrumb, and reads Google's copy of the history directly. Or the writer sends a PDF |
| Writer's control over sharing | Share, preview, leave out the replay, unshare at any time | All or nothing: whoever has edit access sees everything |
| PDF export | *(unverified, probably none)* | Yes |
| Class view | Yes, in Canvas and Blackboard, "to spot outliers" | No |
| School admin dashboard | Yes: totals across the school, with the top 10 sources, once 5 or more people use it | No |
| Data | Stored on Grammarly's servers for up to 10 years | No server. Kept in the browser for 14 days |
| Price | Basic report free. Source names, AI and plagiarism checks need a paid or Education plan | Free |

## Where Breadcrumb is already ahead

These are worth saying plainly in the README and to anyone choosing between the two.

- **Nothing to remember to turn on.** Breadcrumb covers the whole history of a Doc, even if the writer installs it the night before the deadline. Independent reviewers name Authorship's **Unknown** category as its biggest weakness. Unknown covers anything written before tracking was on, and text that Gemini wrote inside the Doc.
- **The reviewer doesn't depend on the writer.** An editor reads Google's copy of the history with their own account. An Authorship report reaches the teacher through the writer.
- **It describes and doesn't judge.** Authorship mixes AI-detection flags into a provenance report. Plagiarism Today found a document labelled 100% Unknown and still flagged for AI patterns, which sends a reader the opposite message from the data.
- **Context for the reader:** questions to ask, time per section, pointing at passages in the Doc, the writer's own explanations, and who wrote what.
- **Privacy.** There is no server and no account, and nothing is kept for longer than 14 days.

## Suggested changes

### Do next

**1. Show the whole text coloured by where it came from.** *(Built on 17 December 2026: the exported report ends with **The text, coloured by source**, and the panel has a **Colour the whole Doc** switch.)* This is the core of an Authorship report, and Breadcrumb doesn't have it. Breadcrumb already knows the source of every character (the authorship map, SPEC section 7.1). Two places to show it:

- In the exported report, a new section, **The text, coloured by source**: the current text of the Doc in mint, solid yellow and pale yellow, with a second cue besides colour (underline style), as the accessibility rules require.
- In the panel, a **Colour the whole Doc** switch that paints every passage in the Doc, not only the one clicked. The painting code already exists for sections. This is the harder half, since Docs paints only what is near the screen.

**2. Say how much of the writing Breadcrumb saw.** *(Built on 17 December 2026: a line under the summary, in the panel and the report.)* This is idea 1 in workings-ideas.md, and Authorship makes it more urgent. Its **Unknown** label tells the reader plainly what it couldn't see. Breadcrumb should say, near the top of the panel and the report: "Breadcrumb was running on this computer for 4 of the 11 writing sessions. It can tell pasted text from other text only in those 4." This turns Breadcrumb's honest gap into a fact the reader sees first, rather than a footnote.

**3. Let the writer name a source and describe their AI use.** Authorship names sources by watching other websites. Breadcrumb won't, because it looks only at the Doc (see "Not for Breadcrumb"). The writer can still say it, and both pieces already exist in the plans:

- **Source on a paste:** the comment dialog already has a "quotation" kind with a citation field (`AnnotationDialog.tsx`). Make a link or citation easy to add, and show it next to the passage in the panel and the report.
- **AI-use statement:** the AI disclosure in SPEC section 6 was never built. A short form (did you use AI, for what, which tools) saved as a Doc comment through the existing comments channel. The report shows it under its own heading, as the writer's words.

This gives a reader what Authorship's source cards give them, with the writer as the author of the claim rather than a monitor.

**4. Try to shrink "Added all at once."** Google's edit history might mark some ways that text arrives: an accepted suggestion, a restored version, Gemini's "Help me write", or Smart Compose. Today they all fall into **Added all at once**. A short spike on real Docs (as in `docs/spikes/google-docs-history.md`) would show which ones the history records. Each one found moves text from "origin unknown" to a plain fact, and Authorship can't do this, because it never sees Google's history.

### Do later

**5. A report a reviewer can open without edit access.** Breadcrumb's biggest practical friction is that a reviewer must be an Editor, and Editors can change the Doc. Authorship's answer is a link. Breadcrumb has no server, so its answer would be a single file the writer sends: a self-contained web page with the summary, the coloured text and a working replay, rather than a PDF. Because the file passes through the writer, this is the case where the dropped seal (workings-ideas.md, "Dropped") is useful again: the code is in `packages/protocol`. The file should say plainly that an editor's own copy is stronger.

**6. Let the writer choose what goes into an exported report.** Authorship lets the writer leave out the replay before sharing. For Breadcrumb this matters only for a file the writer sends (item 5), not for an editor, who sees Google's history anyway. When a part is left out, the report must say so ("The writer left out the replay"), as in workings-ideas.md idea 4.

**7. Replay controls.** Add a speed choice and **Previous session / Next session** buttons. SPEC section 7 always planned both. This is small.

**8. A list of several Docs for a teacher.** Authorship's class view is built "to spot outliers", which is a ranking that Breadcrumb won't make. But a teacher opening 30 Docs one at a time is a real cost. A simple table of the Docs a teacher has opened, with the same plain facts as each summary (sessions, days, share typed, open questions) in alphabetical order, would help without ranking students. Wait until teachers ask for it.

### Blocked or much later

- **Chrome Web Store.** The install gap is large: Authorship is one click and Breadcrumb is a zip in developer mode. This waits for Brown's decision on Google registration.
- **Canvas.** Authorship's Canvas setup needs a server, an LTI app and heavy admin work. Until then, a teacher can ask students to attach the exported report to their Canvas submission.
- **Word.** Word's history works differently. This is a separate product.

## Not for Breadcrumb

These Authorship features conflict with Breadcrumb's permanent rules (section 1 of SPEC.md).

- **Naming a paste's source by watching other websites.** Authorship reads the clipboard and the pages that the writer copies from. Breadcrumb looks only at the Doc. Item 3 lets the writer say where text came from instead.
- **AI detection and plagiarism checks in the report**, and recording the prompts that a writer gave AI tools.
- **AI grading and other writing agents.** Breadcrumb reports how a text was written. It doesn't help write it or grade it.
- **A school dashboard of totals**, and a class view built to find outliers.
- **Keeping data on a server for years.**

## Sources

- Grammarly Authorship product page: https://www.grammarly.com/authorship
- Grammarly support, About Authorship: https://support.grammarly.com/hc/en-us/articles/29548735595405
- Launch post (October 2024): https://www.grammarly.com/blog/academic-writing/grammarly-authorship/
- April 2025 update (Word, citations, AI and plagiarism checks, admin totals): https://grammarly.com/blog/academic-writing/grammarly-authorship-just-got-a-major-update
- Canvas (September 2025): https://www.grammarly.com/blog/writing/grammarly-authorship-is-now-available-in-canvas-lms/
- Blackboard (August 2026): https://www.grammarly.com/blog/academic-writing/grammarly-authorship-is-now-available-in-blackboard/
- Authorship on by default in Grammarly's editor (March 2026): https://www.grammarly.com/blog/company/superhuman-authorship-docs/
- Plagiarism Today, labels and the Humanize problem (November and December 2025): https://www.plagiarismtoday.com/2025/11/06/how-grammarly-launders-ai-generated-content/ and https://www.plagiarismtoday.com/2025/12/11/grammarly-updates-authorship-improves-labeling/
- TechLearning review (updated April 2026): https://techlearning.com/news/grammarly-authorship-i-tested-the-new-ai-and-plagiarism-tool
- TechCrunch on the AI detector as a student self-check (August 2025): https://techcrunch.com/2025/08/18/grammarly-gets-a-design-overhaul-multiple-ai-features
