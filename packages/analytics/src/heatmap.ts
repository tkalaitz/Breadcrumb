import { ACTIVE_GAP_MS } from "./pacing";
import type { SessionView } from "./views";

export interface HeatmapCell {
  inserted: number;
  deleted: number;
}

export interface Heatmap {
  timeBins: number;
  positionBins: number;
  /** cells[time][position]. Position 0 is the start of the document. */
  cells: HeatmapCell[][];
  /** Active writing time covered by the x-axis. Private sessions and long pauses are skipped. */
  totalActiveMs: number;
  /** The time bin each revealed session starts in, for drawing session boundaries. */
  sessionStarts: { index: number; bin: number }[];
}

/**
 * Revision heatmap: x = active writing time, y = relative position in the document at the moment of the edit.
 * Recursive revision shows up as activity returning to earlier parts of the document over time.
 */
export function revisionHeatmap(views: readonly SessionView[], timeBins = 48, positionBins = 24): Heatmap {
  // Active-time clock for every revealed event.
  const clocks: number[][] = [];
  let clock = 0;
  for (const v of views) {
    const times: number[] = [];
    v.events.forEach((e, i) => {
      if (i > 0) {
        const gap = e.t - v.events[i - 1]!.t;
        if (gap < ACTIVE_GAP_MS) clock += gap;
      }
      times.push(clock);
    });
    clocks.push(times);
  }
  const total = clock;

  const cells: HeatmapCell[][] = Array.from({ length: timeBins }, () =>
    Array.from({ length: positionBins }, () => ({ inserted: 0, deleted: 0 })),
  );
  const timeBin = (c: number) => (total === 0 ? 0 : Math.min(timeBins - 1, Math.floor((c / total) * timeBins)));
  const positionBin = (pos: number, len: number) =>
    len === 0 ? 0 : Math.min(positionBins - 1, Math.floor((pos / len) * positionBins));

  const sessionStarts: Heatmap["sessionStarts"] = [];
  let length = 0; // document length, tracked from signed edit counts so private sessions stay consistent
  views.forEach((v, vi) => {
    if (!v.elided && v.events.length) {
      sessionStarts.push({ index: v.index, bin: timeBin(clocks[vi]![0]!) });
      let len = length;
      v.events.forEach((e, ei) => {
        const cell = cells[timeBin(clocks[vi]![ei]!)]![positionBin(e.pos, len)]!;
        cell.inserted += e.ins.length;
        cell.deleted += e.del;
        len += e.ins.length - e.del;
      });
    }
    length += v.added - v.deleted;
  });

  return { timeBins, positionBins, cells, totalActiveMs: total, sessionStarts };
}
