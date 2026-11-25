#!/usr/bin/env node
/**
 * npm run package: a copy of Breadcrumb to share, for people who install it with "Load unpacked".
 * Builds the release version into a folder of its own, adds INSTALL.txt as "How to install.txt", and zips both as
 * release/Breadcrumb-<version>.zip at the root of the repository. dist/ (and a running dev:chrome) stay as they are.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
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

const zip = join(release, `Breadcrumb-${version}.zip`);
rmSync(zip, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zip, "Breadcrumb", "How to install.txt"], { cwd: stage, stdio: "inherit" });
rmSync(stage, { recursive: true, force: true });
console.log(`Made ${zip}`);
