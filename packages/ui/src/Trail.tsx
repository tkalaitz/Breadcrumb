import type { SessionPace } from "@breadcrumb/analytics";
import { formatDay, formatNumber, plural } from "./format";

const W = 320;
const H = 40;
const R_MIN = 3;
const R_MAX = 11;
const GAP = 3;

/**
 * The writing sessions as a breadcrumb trail: one dot per session, placed by when it started and sized by how much
 * text it added. The same growing dots as the logo, drawn from this Doc's own history.
 */
export function Trail({ sessions }: { sessions: readonly SessionPace[] }) {
  if (!sessions.length) return null;
  const first = sessions[0]!.start;
  const last = sessions[sessions.length - 1]!.start;
  const most = Math.max(1, ...sessions.map((s) => s.added));
  const dots = sessions.map((s) => ({ s, r: R_MIN + (R_MAX - R_MIN) * Math.sqrt(s.added / most) }));

  // Place by start time, then push apart any dots that would touch. If that runs off the end, space them evenly.
  const span = W - 2 * R_MAX;
  let xs = dots.map(({ s }) => (last === first ? W / 2 : R_MAX + ((s.start - first) / (last - first)) * span));
  for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i]!, xs[i - 1]! + dots[i - 1]!.r + dots[i]!.r + GAP);
  if (xs.length > 1 && xs[xs.length - 1]! > W - R_MAX) xs = dots.map((_, i) => R_MAX + (i / (dots.length - 1)) * span);

  const biggest = sessions.reduce((a, b) => (b.added > a.added ? b : a));
  const label =
    sessions.length === 1
      ? `One session on ${formatDay(first)}.`
      : `${plural(sessions.length, "session")} from ${formatDay(first)} to ${formatDay(last)}. ` +
        `The most text was added in session ${biggest.index + 1}: ${formatNumber(biggest.added)} characters.`;

  return (
    <figure className="trail">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line x1={xs[0]} x2={xs[xs.length - 1]} y1={H / 2} y2={H / 2} className="trail-line" />
        {dots.map(({ s, r }, i) => (
          <circle key={s.index} cx={xs[i]} cy={H / 2} r={r} className="trail-dot">
            <title>{`Session ${s.index + 1}, ${formatDay(s.start)}: +${formatNumber(s.added)} −${formatNumber(s.deleted)}`}</title>
          </circle>
        ))}
      </svg>
      {sessions.length > 1 && (
        <figcaption className="trail-ends">
          <span>{formatDay(first)}</span>
          <span>{formatDay(last)}</span>
        </figcaption>
      )}
    </figure>
  );
}
