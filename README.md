# Breadcrumb

A Chrome extension for Google Docs that shows how a piece of writing was made: sessions, revisions and where the text came from. Writers see their own process. Reviewers with edit access see the same history, read straight from Google. See [SPEC.md](SPEC.md), section 16.

## Install

1. Go to [the latest release](https://github.com/tkalaitz/Breadcrumb/releases/latest).
2. Under **Assets**, click **Breadcrumb-<version>.zip** to download it. Don't download "Source code": that's the code, not the extension.
3. Unzip the file and follow **How to install.txt** inside it. In short: go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the **Breadcrumb** folder.

Breadcrumb works in desktop Chrome, on Google Docs that you can edit.

## Status

Done: M1 (protocol + analytics) and the Google Docs extension, with writer and reviewer views. Sealing a verifiable record from the extension is next.

Breadcrumb started as a standalone web editor (M2). It was removed on 2026-11-24, since writers shouldn't have to leave Google Docs. Its last version is in the git history (commit `4b7fd83`).

| Package | What it does |
|---|---|
| `packages/protocol` | Event schema, sessions, salted Merkle tree, redaction checkpoints, Ed25519 signing, bundle sealing and verification, signed feedback |
| `packages/analytics` | Authorship map, pacing, revision rhythm, revision heatmap, paste ledger, conversation prompts |
| `packages/samples` | A simulated writer and four demo histories, used by tests and the extension's preview |
| `packages/gdocs` | Converts Google Docs' revision log into Breadcrumb events (per Docs tab), with live paste/IME matching |
| `packages/ui` | React UI for the side panel: summary, process panel, charts, annotation dialog, tooltips, styles |
| `apps/extension` | Chrome extension: the process panel next to any Google Doc ([how to load it](apps/extension/README.md)) |

## Commands

```bash
npm install          # Node 22+ (WebCrypto Ed25519)
npm test             # unit + property tests
npm run typecheck
npm run seed         # writes and verifies samples/*.bpt.json
npm run build        # Chrome extension in apps/extension/dist
npm run dev          # side panel against a simulated Doc at http://localhost:5174/sidepanel.html
npm run dev:chrome   # development build that rebuilds on save and reloads itself in Chrome
python3 scripts/brand.py # regenerate logo variants and icons from brand/breadcrumb-logo.png (needs Pillow)
```
