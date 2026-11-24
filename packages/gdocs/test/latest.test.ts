import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { findLatestRevision } from "../src";

/** A fake Doc with `latest` revisions that counts round trips (parallel probes share a round). */
function fakeDoc(latest: number) {
  let rounds = 0;
  let inRound = false;
  const exists = async (n: number) => {
    if (!inRound) {
      inRound = true;
      rounds++;
      queueMicrotask(() => (inRound = false));
    }
    return n >= 1 && n <= latest;
  };
  return { exists, rounds: () => rounds };
}

describe("findLatestRevision", () => {
  it("finds the latest revision for any history length and any hint", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 200_000 }), fc.integer({ min: 0, max: 200_000 }), async (latest, hint) => {
        expect(await findLatestRevision(fakeDoc(latest).exists, hint)).toBe(latest);
      }),
      { numRuns: 300 },
    );
  });

  it("needs only a handful of round trips", async () => {
    const cold = fakeDoc(4079);
    expect(await findLatestRevision(cold.exists)).toBe(4079);
    expect(cold.rounds()).toBeLessThanOrEqual(7);

    const warm = fakeDoc(4085);
    expect(await findLatestRevision(warm.exists, 4079)).toBe(4085);
    expect(warm.rounds()).toBeLessThanOrEqual(4);
  });
});
