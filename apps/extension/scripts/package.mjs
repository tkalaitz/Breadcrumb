#!/usr/bin/env node
/**
 * npm run package: Breadcrumb's release version, as two zips at the root of the repository.
 * - release/Breadcrumb-<version>.zip: a Breadcrumb folder and "How to install.txt", for people who install it with
 *   "Load unpacked" (attach it to a GitHub release).
 * - release/Breadcrumb-<version>-webstore.zip: the extension's files with manifest.json at the root, which is what
 *   the Chrome Web Store asks for.
 * dist/ (and a running dev:chrome) stay as they are.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(app, "public/manifest.json"), "utf8"));
const release = resolve(app, "../../release");
const stage = join(release, "stage");
const out = join(stage, "Breadcrumb");

rmSync(stage, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const build = (...args) => execFileSync("npx", ["vite", "build", ...args, "--outDir", out, "--logLevel", "warn"], { cwd: app, stdio: "inherit" });
build("--emptyOutDir");
build("-c", "vite.content.config.ts");
build("-c", "vite.painted.config.ts");
cpSync(join(app, "INSTALL.txt"), join(stage, "How to install.txt"));

// Without a Google client ID, the build has no Google sign-in, so it doesn't ask for what sign-in needs: the
// "identity" permission and the Google API addresses. The Chrome Web Store turns down permissions that aren't used.
const envFile = join(app, ".env.local");
const signIn = Boolean(process.env.VITE_GOOGLE_CLIENT_ID || (existsSync(envFile) && /^VITE_GOOGLE_CLIENT_ID=\S+/m.test(readFileSync(envFile, "utf8"))));
const manifestPath = join(out, "manifest.json");
if (!signIn) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.permissions = manifest.permissions.filter((p) => p !== "identity");
  const csp = manifest.content_security_policy;
  csp.extension_pages = csp.extension_pages.replace(/connect-src [^;]*/, "connect-src 'none'");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

const zip = join(release, `Breadcrumb-${version}.zip`);
const store = join(release, `Breadcrumb-${version}-webstore.zip`);
rmSync(zip, { force: true });
rmSync(store, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zip, "Breadcrumb", "How to install.txt"], { cwd: stage, stdio: "inherit" });
// The Chrome Web Store gives Breadcrumb its own ID and refuses a manifest with a "key". (That ID needs its own
// redirect address in the Google sign-in settings: see DEVELOPING.md.)
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
delete manifest.key;
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
execFileSync("zip", ["-q", "-r", "-X", store, "."], { cwd: out, stdio: "inherit" });
rmSync(stage, { recursive: true, force: true });
console.log(`Made ${zip}\nMade ${store} (for the Chrome Web Store)${signIn ? "" : "\nWithout Google sign-in: comments stay in the browser."}`);
