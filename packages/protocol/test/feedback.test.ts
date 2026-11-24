import { describe, expect, it } from "vitest";
import { generateSigningKey, makeTextAnchor, signFeedback, verifyFeedback, type UnsignedFeedback } from "../src";

const root = "a".repeat(64);

describe("feedback", async () => {
  const reviewer = await generateSigningKey();
  const text = "The notebook did not contain a better recipe.";
  const unsigned: UnsignedFeedback = {
    format: "breadcrumb/feedback",
    version: 1,
    bundleRoot: root,
    reviewer: { name: "Prof. Rivera", publicKeyJwk: reviewer.publicKeyJwk },
    comments: [
      {
        id: "c1",
        author: { role: "reviewer", name: "Prof. Rivera" },
        anchor: makeTextAnchor(text, 4, 12),
        body: "Lovely turn.",
        createdAt: "2026-11-23T12:00:00.000Z",
      },
      {
        id: "c2",
        author: { role: "reviewer", name: "Prof. Rivera" },
        anchor: { type: "process", sessionIndex: 2, seq: 140 },
        body: "Your intro got much sharper here.",
        createdAt: "2026-11-23T12:01:00.000Z",
      },
    ],
    returnedAt: "2026-11-23T12:05:00.000Z",
  };

  it("signs and verifies", async () => {
    const fb = await signFeedback(unsigned, reviewer.privateKey);
    expect(await verifyFeedback(JSON.parse(JSON.stringify(fb)), root)).toMatchObject({ ok: true });
    expect(fb.comments[0]!.anchor).toMatchObject({ quote: "notebook", prefix: "The ", suffix: " did not contain a better recipe" });
  });

  it("rejects edited feedback and feedback for another submission", async () => {
    const fb = await signFeedback(unsigned, reviewer.privateKey);
    expect(await verifyFeedback({ ...fb, summary: "added later" }, root)).toMatchObject({ ok: false });
    expect(await verifyFeedback(fb, "b".repeat(64))).toMatchObject({ ok: false, reason: "This feedback is for a different submission." });
  });
});
