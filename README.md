# Breadcrumb

A student-owned writing-process portfolio: write, seal a verifiable record of how the piece was written (with private sessions redacted), and get feedback on both the text and the process. See [SPEC.md](SPEC.md).

## Status

Done: M1 (protocol + analytics), M2 (web editor with capture and live analytics), and a Chrome extension that brings the same process view to Google Docs. Sealing (M3) is next.

| Package | What it does |
|---|---|
| `packages/protocol` | Event schema, sessions, salted Merkle tree, redaction checkpoints, Ed25519 signing, bundle sealing and verification, signed feedback |
| `packages/analytics` | Authorship map, pacing, revision rhythm, revision heatmap, paste ledger, conversation prompts |
| `packages/samples` | A simulated writer and four demo histories |
| `packages/gdocs` | Converts Google Docs' revision log into Breadcrumb events (per Docs tab), with live paste/IME matching |
| `packages/ui` | Shared React UI: process panel, annotation dialog, revision map, styles |
| `apps/web` | The static web app: student editor with provenance capture, live process panel, annotations |
| `apps/extension` | Chrome extension: the process panel next to any Google Doc ([how to load it](apps/extension/README.md)) |

## Commands

```bash
npm install          # Node 22+ (WebCrypto Ed25519)
npm test             # unit + property tests
npm run typecheck
npm run seed         # writes and verifies samples/*.bpt.json
npm run dev          # web app at http://localhost:5173
npm run build        # static build in apps/web/dist
npm run build:extension  # Chrome extension in apps/extension/dist
npm run dev:extension    # side panel against a simulated Doc at http://localhost:5174/sidepanel.html
```
