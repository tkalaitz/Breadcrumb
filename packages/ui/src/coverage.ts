import { plural } from "./format";

/** How many of the writing sessions Breadcrumb was running for on this computer. */
export interface Coverage {
  sessions: number;
  /** Sessions it was running for from start to end (or nearly). */
  seen: number;
  /** Sessions it was running for only part of the time. */
  partly: number;
}

/** Slack around each stretch: the page notes it's open every 30 s, and a hidden tab's timer can run once a minute. */
const SLACK_MS = 60_000;
/** A session counts as seen when Breadcrumb was running for this share of it. */
const SEEN_SHARE = 0.9;

/**
 * Which sessions Breadcrumb saw on this computer, from the stretches when the Doc was open with Breadcrumb running and
 * the times of the pastes it noted. A session with a noted paste counts as seen: Breadcrumb was running then, and
 * older versions noted pastes but not when the Doc was open.
 */
export function coverageOf(
  sessions: readonly { start: number; end: number }[],
  open: readonly (readonly [number, number])[],
  signalTimes: readonly number[] = [],
): Coverage {
  const stretches = [...open].map(([a, b]) => [a - SLACK_MS, b + SLACK_MS] as const).sort((x, y) => x[0] - y[0]);
  let seen = 0;
  let partly = 0;
  for (const s of sessions) {
    if (signalTimes.some((t) => t >= s.start - SLACK_MS && t <= s.end + SLACK_MS)) {
      seen++;
      continue;
    }
    // How much of the session the stretches cover, counting overlapping stretches once.
    let covered = 0;
    let reach = s.start;
    for (const [a, b] of stretches) {
      if (b <= reach) continue;
      if (a >= s.end) break;
      const from = Math.max(a, reach);
      const to = Math.min(b, s.end);
      if (to > from) covered += to - from;
      reach = Math.max(reach, to);
    }
    const length = s.end - s.start;
    const touched = stretches.some(([a, b]) => a <= s.end && b >= s.start);
    if (touched && (length <= 0 || covered / length >= SEEN_SHARE)) seen++;
    else if (touched) partly++;
  }
  return { sessions: sessions.length, seen, partly };
}

/**
 * The coverage in plain words, for the top of the panel and the report. It says only what Breadcrumb could see, so a
 * reader knows how far "Pasted from elsewhere" goes before they read the rest.
 */
export function describeCoverage(c: Coverage): string | null {
  if (!c.sessions) return null;
  const all = c.sessions === 1 ? "the writing session" : `all ${c.sessions} writing sessions`;
  if (c.seen === c.sessions) return `Breadcrumb was running on this computer during ${all}, so it could see any text pasted here.`;
  if (!c.seen && !c.partly) {
    const any = c.sessions === 1 ? "the writing session" : `any of the ${c.sessions} writing sessions`;
    return `Breadcrumb wasn't running on this computer during ${any}. It can't tell pasted text from other text that appeared all at once, so all of it shows as “Added all at once”.`;
  }
  const more = c.partly ? `, and for part of ${c.partly === 1 ? "1 more" : `${c.partly} more`}` : "";
  return `Breadcrumb was running on this computer during ${c.seen} of the ${plural(c.sessions, "writing session")}${more}. It can tell pasted text from other text only while it was running.`;
}
