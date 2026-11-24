import { useId, useState } from "react";
import type { Heatmap as HeatmapData } from "@breadcrumb/analytics";
import { formatDuration, formatNumber } from "./format";

const W = 480;
const H = 220;

/** Revision map with a table equivalent. Hatching marks deletion-heavy cells so the chart doesn't rely on color alone. */
export function Heatmap({ data }: { data: HeatmapData }) {
  const [asTable, setAsTable] = useState(false);
  const patternId = useId().replace(/:/g, "");
  const cw = W / data.timeBins;
  const ch = H / data.positionBins;
  let max = 1;
  for (const col of data.cells) for (const c of col) max = Math.max(max, c.inserted + c.deleted);

  const hotspots = data.cells
    .flatMap((col, t) => col.map((c, p) => ({ t, p, ...c, total: c.inserted + c.deleted })))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);
  const slice = (data.totalActiveMs / data.timeBins) | 0;

  return (
    <div className="heatmap">
      {asTable ? (
        <table className="data-table">
          <caption className="sr-only">Most-edited moments, by active writing time and position in the draft</caption>
          <thead>
            <tr>
              <th scope="col">Writing time</th>
              <th scope="col">Part of draft</th>
              <th scope="col">Added</th>
              <th scope="col">Deleted</th>
            </tr>
          </thead>
          <tbody>
            {hotspots.map((h) => (
              <tr key={`${h.t}-${h.p}`}>
                <td>{formatDuration(h.t * slice)}–{formatDuration((h.t + 1) * slice)}</td>
                <td>
                  {Math.round((h.p / data.positionBins) * 100)}–{Math.round(((h.p + 1) / data.positionBins) * 100)}%
                </td>
                <td>{formatNumber(h.inserted)}</td>
                <td>{formatNumber(h.deleted)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <figure className="heatmap-figure">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revision map. Use “Show as table” for the data.">
            <defs>
              <pattern id={patternId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="4" height="4" fill="var(--surface)" />
                <line x1="0" y1="0" x2="0" y2="4" stroke="var(--delete)" strokeWidth="1.6" />
              </pattern>
            </defs>
            <rect width={W} height={H} fill="var(--bg)" />
            {data.cells.map((col, t) =>
              col.map((c, p) => {
                const total = c.inserted + c.deleted;
                if (!total) return null;
                const opacity = 0.25 + 0.75 * Math.sqrt(total / max);
                const deleting = c.deleted > c.inserted;
                return (
                  <rect
                    key={`${t}-${p}`}
                    x={t * cw}
                    y={p * ch}
                    width={cw + 0.5}
                    height={ch + 0.5}
                    fill={deleting ? `url(#${patternId})` : "var(--insert)"}
                    opacity={opacity}
                  />
                );
              }),
            )}
            {data.sessionStarts.slice(1).map((s) => (
              <line key={s.index} x1={s.bin * cw} x2={s.bin * cw} y1={0} y2={H} stroke="var(--grid)" strokeDasharray="3 3" />
            ))}
          </svg>
          <figcaption className="heatmap-axes">
            <span>Start of draft ↑</span>
            <span>Writing time →</span>
          </figcaption>
          {/* Each swatch is drawn with the same fill as the mark it explains. */}
          <div className="heatmap-key">
            <span>
              <svg width="12" height="12" aria-hidden="true">
                <rect width="12" height="12" fill="var(--insert)" />
              </svg>
              Mostly adding
            </span>
            <span>
              <svg width="12" height="12" aria-hidden="true">
                <rect width="12" height="12" fill={`url(#${patternId})`} />
              </svg>
              Mostly deleting
            </span>
            <span>
              <svg width="12" height="12" aria-hidden="true">
                <line x1="6" x2="6" y1="0" y2="12" stroke="var(--grid)" strokeDasharray="3 3" strokeWidth="1.5" />
              </svg>
              New session
            </span>
          </div>
        </figure>
      )}
      <button type="button" className="link-button" onClick={() => setAsTable((v) => !v)}>
        {asTable ? "Show as chart" : "Show as table"}
      </button>
    </div>
  );
}
