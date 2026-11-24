import type { SessionView } from "./views";

export interface RevisionRhythm {
  perSession: { index: number; added: number; deleted: number; elided: boolean }[];
  totalAdded: number;
  totalDeleted: number;
  /** Characters deleted per character added, across the whole history (0 when nothing was added). */
  deletionRatio: number;
}

export function revisionRhythm(views: readonly SessionView[]): RevisionRhythm {
  const perSession = views.map(({ index, added, deleted, elided }) => ({ index, added, deleted, elided }));
  const totalAdded = perSession.reduce((n, s) => n + s.added, 0);
  const totalDeleted = perSession.reduce((n, s) => n + s.deleted, 0);
  return { perSession, totalAdded, totalDeleted, deletionRatio: totalAdded ? totalDeleted / totalAdded : 0 };
}
