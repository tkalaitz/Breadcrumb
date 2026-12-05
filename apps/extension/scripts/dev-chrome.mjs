/**
 * npm run dev:chrome: build the extension for development, rebuild on every save, and tell the loaded extension.
 *
 * - Builds dist/ in development mode (readable code, inline source maps), then watches all three bundles.
 * - Serves the build number at http://127.0.0.1:5199/version. The development build of the extension asks for it
 *   about once a second and reloads itself (see src/background.ts):
 *     only the side panel changed  -> the panel reloads and stays open;
 *     anything else changed        -> Breadcrumb reloads, then the open Google Docs tabs reload.
 * - Marks dist/manifest.json as "(dev)" and lets it reach that local address. `npm run build` never does either.
 *
 * Load dist/ in chrome://extensions once and reload it by hand the first time; after that it reloads itself.
 */
import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const PORT = 5199;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");

/** One dev run: a new run means Chrome is running code from another run, so it reloads in full. */
const run = Date.now();
const state = { version: 0, full: 0 };

const log = (message) => console.log(`${new Date().toLocaleTimeString()}  ${message}`);

// ---------------------------------------------------------------------------
// The build number, for the extension
// ---------------------------------------------------------------------------

createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (req.url?.startsWith("/version")) {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ run, ...state }));
  }
  res.writeHead(404).end();
})
  .on("error", (err) => {
    console.error(`Cannot listen on 127.0.0.1:${PORT} (${err.code}). Is another "npm run dev:chrome" running?`);
    process.exit(1);
  })
  .listen(PORT, "127.0.0.1");

// Several bundles can finish within a moment of each other: count them as one change.
let pending = null;
let timer = null;
function changed(kind) {
  pending = pending === "full" || kind === "full" ? "full" : "panel";
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.version += 1;
    if (pending === "full") state.full = state.version;
    log(pending === "full" ? "Rebuilt. Reloading Breadcrumb and the open Docs." : "Rebuilt the panel. Reloading it.");
    pending = null;
  }, 250);
}

// ---------------------------------------------------------------------------
// The development manifest
// ---------------------------------------------------------------------------

const manifestPath = resolve(dist, "manifest.json");
async function markManifest() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.name.endsWith(" (dev)")) return;
  manifest.name += " (dev)";
  manifest.host_permissions = [...(manifest.host_permissions ?? []), `http://127.0.0.1:${PORT}/*`];
  // The release policy lets extension pages connect only to Google. The development build must reach the build number too.
  const csp = manifest.content_security_policy;
  if (csp?.extension_pages) csp.extension_pages = csp.extension_pages.replace("connect-src ", `connect-src http://127.0.0.1:${PORT} `);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

const hashOf = async (path) => {
  try {
    return createHash("sha1").update(await readFile(path)).digest("hex");
  } catch {
    return "";
  }
};

/**
 * The parts of the main bundle that need a full reload when they change: the background worker and the manifest.
 * The manifest is compared at its source, since the copy in dist/ is marked "(dev)" after every build.
 */
let core = "";
async function mainKind() {
  await markManifest();
  const now = (await hashOf(resolve(dist, "background.js"))) + (await hashOf(resolve(root, "public", "manifest.json")));
  const kind = now === core ? "panel" : "full";
  core = now;
  return kind;
}

// ---------------------------------------------------------------------------
// Watch the three bundles
// ---------------------------------------------------------------------------

/** Starts a watching build. Resolves after its first build; later builds report a change. */
function watch(configFile, name, kindAfterBuild, copyPublicDir) {
  return new Promise(async (ready) => {
    let first = true;
    const watcher = await build({
      root,
      configFile: resolve(root, configFile),
      mode: "development",
      logLevel: "warn",
      // Only the main bundle copies public/ (the manifest and icons), so the others can't undo the "(dev)" mark.
      build: { watch: {}, emptyOutDir: false, minify: false, sourcemap: "inline", copyPublicDir },
    });
    watcher.on("event", async (e) => {
      if (e.code === "BUNDLE_END") e.result?.close?.();
      if (e.code === "ERROR") log(`${name} failed: ${e.error?.message ?? e.error}`);
      if (e.code !== "END") return;
      const kind = await kindAfterBuild();
      if (first) {
        first = false;
        ready();
      } else changed(kind);
    });
  });
}

await rm(dist, { recursive: true, force: true });
log("Building Breadcrumb for development…");
await watch("vite.config.ts", "Side panel", mainKind, true);
await watch("vite.content.config.ts", "Content script", async () => "full", false);
await watch("vite.painted.config.ts", "Page script", async () => "full", false);
log(`Ready. Load apps/extension/dist in chrome://extensions (reload it once by hand the first time).`);
log(`Watching for changes. The extension checks http://127.0.0.1:${PORT}/version and reloads itself.`);
