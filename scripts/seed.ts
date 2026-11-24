/**
 * Writes the demo assignment and four sample submissions to ./samples, then verifies each file from disk.
 * Usage: npm run seed
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { canonicalize, isElided, verifyBundle } from "@breadcrumb/protocol";
import { analyzeBundle } from "@breadcrumb/analytics";
import { buildSamples } from "@breadcrumb/samples";

const OUT = join(import.meta.dirname, "..", "samples");

const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;

async function main() {
  await mkdir(OUT, { recursive: true });
  const { assignment, samples } = await buildSamples();
  await writeFile(join(OUT, `${assignment.id}.bpa.json`), `${JSON.stringify(assignment, null, 2)}\n`);

  let failures = 0;
  for (const { script, bundle } of samples) {
    const file = join(OUT, `${script.id}.bpt.json`);
    await writeFile(file, `${JSON.stringify(bundle)}\n`);

    const fromDisk = JSON.parse(await readFile(file, "utf8"));
    const report = await verifyBundle(fromDisk);
    const a = analyzeBundle(fromDisk);
    const failed = report.checks.filter((c) => c.status === "fail");
    failures += failed.length;

    const sizeKb = Math.round(Buffer.byteLength(canonicalize(fromDisk)) / 1024);
    const events = bundle.sessions.reduce((n, s) => n + (isElided(s) ? 0 : s.events.length), 0);
    console.log(`\n${script.writer}, "${script.title}" → samples/${script.id}.bpt.json (${sizeKb} KB)`);
    console.log(`  ${report.ok ? "VERIFIED" : "FAILED"}: ${report.checks.map((c) => `${c.id}=${c.status}`).join(", ")}`);
    for (const c of failed) console.log(`    ✗ ${c.label}: ${c.detail}`);
    console.log(
      `  ${bundle.sessions.length} sessions over ${a.pacing.spanDays} days, ${events} edits, ${minutes(a.pacing.totalActiveMs)} active, ` +
        `${a.text.split(/\s+/).filter(Boolean).length} words, deletion ratio ${a.rhythm.deletionRatio.toFixed(2)}`,
    );
    console.log(`  sessions: ${report.sessions.map((s) => (s.elided ? "private" : `${s.start}→${s.end}`)).join(" | ")}`);
    console.log(`  prompts: ${a.prompts.length ? a.prompts.map((p) => p.message).join(" / ") : "none"}`);
  }

  if (failures) {
    console.error(`\n${failures} verification check(s) failed.`);
    process.exit(1);
  }
  console.log(`\nWrote ${samples.length} verified bundles and 1 assignment to samples/.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
