const GALLOP = Array.from({ length: 16 }, (_, i) => 2 ** i); // 1, 2, 4, … 32768
const PARALLEL = 8;

/**
 * Highest revision number of a Doc. Docs has no endpoint for it, so probe: one parallel round at doubling
 * distances above a known revision brackets it, then rounds of parallel probes narrow the bracket.
 * Correct because revision existence is monotonic (every revision up to the latest exists).
 * `exists(n)` must report whether revision n can be loaded. Returns 0 for a Doc with no revisions.
 */
export async function findLatestRevision(exists: (revision: number) => Promise<boolean>, hint = 0): Promise<number> {
  const probe = (n: number) => (n >= 1 ? exists(n) : Promise.resolve(false));
  let lo = hint >= 1 && (await probe(hint)) ? hint : (await probe(1)) ? 1 : 0;
  if (lo === 0) return 0;

  let hi = 0;
  while (!hi) {
    const found = await Promise.all(GALLOP.map((d) => probe(lo + d)));
    const firstMissing = found.indexOf(false);
    if (firstMissing === -1) {
      lo += GALLOP[GALLOP.length - 1]!;
      continue;
    }
    hi = lo + GALLOP[firstMissing]!;
    if (firstMissing > 0) lo += GALLOP[firstMissing - 1]!;
  }

  while (hi - lo > 1) {
    const n = Math.min(PARALLEL, hi - lo - 1);
    const points = [...new Set(Array.from({ length: n }, (_, i) => lo + Math.round(((i + 1) * (hi - lo)) / (n + 1))))].filter(
      (p) => p > lo && p < hi,
    );
    const found = await Promise.all(points.map(probe));
    points.forEach((p, i) => {
      if (found[i]) lo = Math.max(lo, p);
      else hi = Math.min(hi, p);
    });
  }
  return lo;
}
