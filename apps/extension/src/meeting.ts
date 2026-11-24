/**
 * Where the two halves of the line to a passage meet: the panel item's height, in the page's own coordinates.
 * Shared by painted.ts (which runs in the Docs page), the side panel, and their tests.
 *
 * Each side learns where it sits on the screen from the pointer: a pointer event carries its position both in the
 * page (clientY) and on the screen (screenY). Only events with real movement count. When content scrolls under a
 * still pointer, Chrome sends made-up moves with no movement, and their screen position can't be trusted. The median
 * of the last few samples keeps one odd event from moving the line.
 */

/** The height of the panel item the line goes to. See LineHeight in messages.ts. */
export interface LineHeight {
  screenY: number | null;
  fromBottom: number;
  dpr: number;
}

export interface Sample {
  client: number;
  screen: number;
}

/** What one side has learned about where it sits on the screen. */
export interface ScreenMap {
  /** The last few real pointer positions, newest last. */
  samples: Sample[];
}

export const emptyMap: ScreenMap = { samples: [] };

const KEEP = 7;
/** Pointer positions closer than this can't measure the zoom. */
const SPREAD = 40;

/** Folds one pointer event into the map. Events without movement are ignored. */
export function learn(map: ScreenMap, client: number, screen: number, moved: boolean): ScreenMap {
  if (!moved) return map;
  return { samples: [...map.samples, { client, screen }].slice(-KEEP) };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Screen pixels per page pixel (the zoom), from the two samples furthest apart, or null if none are far enough. */
export function scaleOf(map: ScreenMap): number | null {
  let best: [Sample, Sample] | null = null;
  for (const a of map.samples)
    for (const b of map.samples) if (b.client - a.client >= SPREAD && (!best || b.client - a.client > best[1].client - best[0].client)) best = [a, b];
  if (!best) return null;
  const scale = (best[1].screen - best[0].screen) / (best[1].client - best[0].client);
  return scale > 0.25 && scale < 5 ? Math.round(scale * 100) / 100 : null;
}

/** Where this side's top edge is on the screen, or null before the pointer has moved over it. */
export function topOf(map: ScreenMap, scale: number): number | null {
  return map.samples.length ? median(map.samples.map((s) => s.screen - s.client * scale)) : null;
}

export interface Viewport {
  innerHeight: number;
  devicePixelRatio: number;
}

export function meetingHeight(at: LineHeight, map: ScreenMap, view: Viewport): number {
  // The page and the panel can be zoomed differently; devicePixelRatio includes the zoom.
  const zoom = view.devicePixelRatio / at.dpr;
  const scale = scaleOf(map) ?? zoom;
  const top = topOf(map, scale);
  if (at.screenY !== null && top !== null) return (at.screenY - top) / scale;
  // Not learned yet: assume the panel and the page end at the same place, the bottom of the window.
  return view.innerHeight - at.fromBottom / zoom;
}
