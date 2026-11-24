import { useId } from "react";
import type { SessionPace } from "@breadcrumb/analytics";
import { formatNumber, plural } from "./format";

const W = 320;
/** Height for the columns above and below the line, shared on one scale. */
const PLOT = 104;
/** Room above the tallest column for its value. */
const VALUE = 16;
const DAY = 86_400_000;
/** Past this many days, one column per week. */
const MAX_DAYS = 28;

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const longDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

function midnight(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days from a to b (both midnights), safe across daylight-saving changes. */
const daysBetween = (a: number, b: number) => Math.round((b - a) / DAY);

interface Bin {
  start: number;
  added: number;
  deleted: number;
  sessions: number;
}

/**
 * When the text was written: one column per calendar day (or week, for long histories) from the first session to the
 * last. Text added rises above the line in the data hue; text deleted hangs below it, hatched like "Mostly deleting"
 * in the revision map, on the same scale. Days with no writing stay as gaps, so the rhythm is visible.
 */
export function WritingDays({ sessions }: { sessions: readonly SessionPace[] }) {
  const hatch = useId().replace(/:/g, "");
  if (!sessions.length) return null;

  const first = midnight(sessions[0]!.start);
  const span = daysBetween(first, midnight(sessions[sessions.length - 1]!.start)) + 1;
  const weekly = span > MAX_DAYS;
  const per = weekly ? 7 : 1;
  const bins: Bin[] = Array.from({ length: Math.ceil(span / per) }, (_, i) => ({ start: first + i * per * DAY, added: 0, deleted: 0, sessions: 0 }));
  for (const s of sessions) {
    const bin = bins[Math.floor(daysBetween(first, midnight(s.start)) / per)]!;
    bin.added += s.added;
    bin.deleted += s.deleted;
    bin.sessions += 1;
  }

  const up = Math.max(1, ...bins.map((b) => b.added));
  const down = Math.max(0, ...bins.map((b) => b.deleted));
  const unit = PLOT / (up + down);
  const base = VALUE + up * unit;
  const height = base + down * unit + 2;
  const slot = W / bins.length;
  const bar = Math.max(2, Math.min(28, slot * 0.62));
  const valuesFit = slot >= 38;
  const busiest = bins.reduce((a, b) => (b.added > a.added ? b : a));
  // Dates under the columns, as many as fit without touching (about 52px each), most useful first: the busiest day,
  // the first and last days, then the other days with writing. Empty days stay unlabelled; their gaps say enough.
  const order = [
    bins.indexOf(busiest),
    0,
    bins.length - 1,
    ...bins
      .map((b, i) => [b, i] as const)
      .filter(([b]) => b.sessions > 0)
      .sort(([a], [b]) => b.added - a.added)
      .map(([, i]) => i),
  ];
  const labelled = bins.map(() => false);
  const placed: number[] = [];
  for (const i of order) {
    const x = (i + 0.5) * slot;
    if (labelled[i] || placed.some((p) => Math.abs(p - x) < 52)) continue;
    labelled[i] = true;
    placed.push(x);
  }
  const unitWord = weekly ? "week" : "day";
  const label =
    `Characters added and deleted each ${unitWord}, ${shortDate.format(bins[0]!.start)} to ${shortDate.format(bins[bins.length - 1]!.start)}. ` +
    `${plural(bins.filter((b) => b.sessions).length, `${unitWord} with writing`, `${unitWord}s with writing`)} of ${bins.length}. ` +
    `The most text was added ${weekly ? "in the week of" : "on"} ${longDate.format(busiest.start)}: ${formatNumber(busiest.added)} characters.`;

  return (
    <figure className="days">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        <defs>
          <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="var(--surface)" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--delete)" strokeWidth="1.6" />
          </pattern>
        </defs>
        {bins.map((b, i) => {
          const x = i * slot + (slot - bar) / 2;
          const hAdd = b.added * unit;
          const hDel = b.deleted * unit;
          const when = weekly ? `Week of ${longDate.format(b.start)}` : longDate.format(b.start);
          return (
            <g key={b.start}>
              <title>
                {b.sessions
                  ? `${when}: ${plural(b.sessions, "session")}, +${formatNumber(b.added)} −${formatNumber(b.deleted)} characters`
                  : `${when}: no writing`}
              </title>
              {/* A wide invisible target, so the day's tooltip is easy to reach. */}
              <rect x={i * slot} y={0} width={slot} height={height} fill="transparent" />
              {hAdd > 0 && <rect x={x} y={base - Math.max(hAdd, 1.5)} width={bar} height={Math.max(hAdd, 1.5)} className="days-added" />}
              {hDel > 0 && <rect x={x} y={base} width={bar} height={Math.max(hDel, 1.5)} fill={`url(#${hatch})`} />}
              {valuesFit && b.added > 0 && (
                <text x={x + bar / 2} y={base - Math.max(hAdd, 1.5) - 4} textAnchor="middle" className="days-value">
                  {`+${formatNumber(b.added)}`}
                </text>
              )}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={base} y2={base} className="days-base" />
      </svg>
      <div className="days-axis" aria-hidden="true">
        {bins.map((b, i) => (
          <span key={b.start} style={{ left: `${((i + 0.5) / bins.length) * 100}%` }} className={labelled[i] ? "" : "days-axis-skip"}>
            {shortDate.format(b.start)}
          </span>
        ))}
      </div>
      <figcaption className="days-key">
        <span>
          <svg width="12" height="12" aria-hidden="true">
            <rect width="12" height="12" className="days-added" />
          </svg>
          Added
        </span>
        <span>
          <svg width="12" height="12" aria-hidden="true">
            <rect width="12" height="12" fill={`url(#${hatch})`} />
          </svg>
          Deleted
        </span>
        <span className="days-unit">Characters per {unitWord}</span>
      </figcaption>
    </figure>
  );
}
