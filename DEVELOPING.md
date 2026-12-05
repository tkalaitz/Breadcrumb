# Developing Breadcrumb

Breadcrumb is a Chrome extension for Google Docs, built from a few TypeScript packages in one npm workspace. The design is in [SPEC.md](SPEC.md), section 16. For how the extension is built, loaded and shared, see [apps/extension/README.md](apps/extension/README.md).

## Status

Done: M1 (protocol + analytics) and the Google Docs extension. Sealing a verifiable record from the extension is next.

Breadcrumb started as a standalone web editor (M2). It was removed on 2026-11-24, since writers shouldn't have to leave Google Docs. Its last version is in the git history (commit `4b7fd83`).

## Packages

| Package | What it does |
|---|---|
| `packages/protocol` | Event schema, sessions, salted Merkle tree, redaction checkpoints, Ed25519 signing, bundle sealing and verification, signed feedback |
| `packages/analytics` | Authorship map (with text followed through moves), pacing, revision rhythm, paste ledger (with when pasted text was deleted and what replaced it), conversation prompts |
| `packages/samples` | A simulated writer and four demo histories, used by tests and the extension's preview |
| `packages/gdocs` | Converts Google Docs' revision log into Breadcrumb events (per Docs tab), with live paste/IME matching |
| `packages/ui` | React UI for the side panel: summary, process panel, charts, annotation dialog, tooltips, styles |
| `apps/extension` | Chrome extension: the process panel next to any Google Doc |

## Commands

```bash
npm install          # Node 22+ (WebCrypto Ed25519)
npm test             # unit + property tests
npm run typecheck
npm run seed         # writes and verifies samples/*.bpt.json
npm run build        # Chrome extension in apps/extension/dist
npm run dev          # side panel against a simulated Doc at http://localhost:5174/sidepanel.html
npm run dev:chrome   # development build that rebuilds on save and reloads itself in Chrome
npm run package      # release zip in release/Breadcrumb-<version>.zip, to attach to a GitHub release
python3 scripts/brand.py # regenerate logo variants and icons from brand/breadcrumb-logo.png (needs Pillow)
```

## Google sign-in (shared comments)

Comments are saved as Google Docs comments, which needs a Google OAuth client. Without one, the build has no **Connect Google account** link and comments stay in the browser.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (under the brown.edu organization, if the testers are all at Brown: then the consent screen can be **Internal** and needs no Google review).
2. Enable the **Google Drive API**.
3. Set up the OAuth consent screen and add the scope `https://www.googleapis.com/auth/drive`. It's a restricted scope: an **External** app stays in testing mode (up to 100 listed test users, with Google's "unverified app" warning) until Google verifies it.
4. Create an OAuth client ID of type **Web application**, with this authorized redirect URI:
   ```
   https://ojpdfiekhmdihncaegfididcmbakenij.chromiumapp.org/
   ```
   That's the extension ID fixed by the `key` in `apps/extension/public/manifest.json`. A copy from the Chrome Web Store gets a different ID: add its `https://<id>.chromiumapp.org/` too.
5. Put the client ID in `apps/extension/.env.local` (not committed), then build again:
   ```bash
   echo "VITE_GOOGLE_CLIENT_ID=<client id>.apps.googleusercontent.com" > apps/extension/.env.local
   ```

## Releasing a new version

1. Raise `version` in `apps/extension/public/manifest.json` and `apps/extension/package.json`.
2. Run `npm run package`.
3. Publish the zip as a GitHub release. The README links to the latest release.

```bash
gh release create v<version> release/Breadcrumb-<version>.zip --title "Breadcrumb <version>" --notes "What changed"
```
