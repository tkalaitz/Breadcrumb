import type { EditEvent } from "@breadcrumb/protocol";
import type { SessionView } from "./views";

/** Pauses shorter than this count as active writing time. */
export const ACTIVE_GAP_MS = 2 * 60 * 1000;

export function activeMs(events: readonly EditEvent[]): number {
  let total = 0;
  for (let i = 1; i < events.length; i++) {
    const gap = events[i]!.t - events[i - 1]!.t;
    if (gap < ACTIVE_GAP_MS) total += gap;
  }
  return total;
}

export interface SessionPace {
  index: number;
  start: number;
  end: number;
  elided: boolean;
  /** Undefined for private sessions: only their start, end and size are known. */
  activeMs?: number;
  added: number;
  deleted: number;
}

export interface DayPace {
  /** YYYY-MM-DD in the requested time zone. */
  date: string;
  sessions: number;
  activeMs: number;
  netChars: number;
}

export interface Pacing {
  sessions: SessionPace[];
  days: DayPace[];
  totalActiveMs: number;
  /** Calendar days from the first to the last session, inclusive. */
  spanDays: number;
}

export function dayKey(t: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

export function pacing(views: readonly SessionView[], options: { timeZone?: string } = {}): Pacing {
  const sessions: SessionPace[] = views.map((v) => ({
    index: v.index,
    start: v.start,
    end: v.end,
    elided: v.elided,
    ...(v.elided ? {} : { activeMs: activeMs(v.events) }),
    added: v.added,
    deleted: v.deleted,
  }));

  const byDay = new Map<string, DayPace>();
  for (const s of sessions) {
    const date = dayKey(s.start, options.timeZone);
    const day = byDay.get(date) ?? { date, sessions: 0, activeMs: 0, netChars: 0 };
    day.sessions += 1;
    day.activeMs += s.activeMs ?? 0;
    day.netChars += s.added - s.deleted;
    byDay.set(date, day);
  }
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));

  let spanDays = 0;
  if (days.length) {
    const first = Date.parse(`${days[0]!.date}T00:00:00Z`);
    const last = Date.parse(`${days[days.length - 1]!.date}T00:00:00Z`);
    spanDays = Math.round((last - first) / 86_400_000) + 1;
  }

  return {
    sessions,
    days,
    totalActiveMs: sessions.reduce((n, s) => n + (s.activeMs ?? 0), 0),
    spanDays,
  };
}
