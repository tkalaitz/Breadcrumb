import {
  countChanges,
  isElided,
  splitSessions,
  type Bundle,
  type EditEvent,
  type Segment,
} from "@breadcrumb/protocol";

/**
 * One session as analytics sees it. Built from a sealed bundle (reviewer) or from a live event log (student),
 * so both views run the same computations. Private sessions carry their summary but no events.
 */
export interface SessionView {
  index: number;
  start: number;
  end: number;
  added: number;
  deleted: number;
  elided: boolean;
  events: EditEvent[];
  checkpoint?: Segment[];
}

export function viewsFromBundle(bundle: Bundle): SessionView[] {
  return bundle.payload.sessionSummaries.map((sum, i) => {
    const s = bundle.sessions[i]!;
    const revealed = isElided(s) ? null : s;
    return {
      ...sum,
      events: revealed?.events ?? [],
      ...(revealed?.checkpoint ? { checkpoint: revealed.checkpoint } : {}),
    };
  });
}

export function viewsFromEvents(events: readonly EditEvent[], gapMs?: number): SessionView[] {
  return splitSessions(events, gapMs).map((sessionEvents, index) => ({
    index,
    start: sessionEvents[0]!.t,
    end: sessionEvents[sessionEvents.length - 1]!.t,
    ...countChanges(sessionEvents),
    elided: false,
    events: sessionEvents,
  }));
}
