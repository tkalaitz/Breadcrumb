const nf = new Intl.NumberFormat();

export const formatNumber = (n: number) => nf.format(n);

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (ms > 0 && minutes === 0) return "under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const formatDateTime = (t: number) =>
  new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(t);

export const formatDay = (t: number) => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(t);

export const formatTime = (t: number) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(t);

export function formatRelative(t: number, now = Date.now()): string {
  const diff = now - t;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} h ago`;
  return formatDay(t);
}

export const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

export const plural = (n: number, word: string, pluralWord = `${word}s`) => `${formatNumber(n)} ${n === 1 ? word : pluralWord}`;
