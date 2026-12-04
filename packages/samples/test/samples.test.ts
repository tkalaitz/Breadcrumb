import { describe, expect, it } from "vitest";
import { isElided, verifyBundle } from "@breadcrumb/protocol";
import { analyzeBundle } from "@breadcrumb/analytics";
import { buildSamples } from "../src";

describe("demo samples", async () => {
  const { samples } = await buildSamples();

  it("builds four samples", () => {
    expect(samples.map((s) => s.script.id)).toEqual(["iterative-reviser", "dictation-user", "external-paste", "redacted-session"]);
  });

  for (const { script, bundle } of samples) {
    describe(script.id, () => {
      it("verifies after a JSON round trip", async () => {
        const report = await verifyBundle(JSON.parse(JSON.stringify(bundle)));
        expect(report.checks.filter((c) => c.status === "fail")).toEqual([]);
      });

      it("raises exactly the expected conversation prompts", () => {
        expect(analyzeBundle(bundle).prompts.map((p) => p.rule)).toEqual(script.expectedPrompts);
      });

      it("makes exactly the intended sessions private", () => {
        expect(bundle.sessions.filter(isElided).map((s) => s.index)).toEqual(script.redact);
      });
    });
  }

  it("spans multiple sessions on multiple days", () => {
    for (const { bundle } of samples) expect(bundle.sessions.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps private notes out of the redacted sample", () => {
    const json = JSON.stringify(samples[3]!.bundle);
    for (const secret of ["piano", "hardware store", "embarrassed"]) expect(json).not.toContain(secret);
  });

  it("classifies dictated text as dictation, not pasting", () => {
    const a = analyzeBundle(samples[1]!.bundle);
    expect(a.ledger).toEqual([]);
    expect(a.composition.annotated + (a.composition.bySource.burst ?? 0)).toBeGreaterThan(a.composition.total / 2);
  });

  it("points the paste prompt at paragraph 2 of the paste sample", () => {
    const [prompt] = analyzeBundle(samples[2]!.bundle).prompts;
    expect(prompt!.message).toMatch(/^Paragraph 2 contains \d+ words that were pasted in/);
  });
});
