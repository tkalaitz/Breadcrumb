import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LocateProps, LocateTarget } from "@breadcrumb/ui";
import { emptyMap, learn, topOf } from "../meeting";
import type { LineHeight } from "../messages";
import type { Bridge } from "./bridge";

const NOTES = {
  "other-tab": "This passage is in a different Docs tab. Open that tab in the Doc, then try again.",
  missing: "Breadcrumb cannot find this passage in the Doc. The text may have changed.",
  reload: "Reload the browser tab of the Doc to use this. You installed or updated Breadcrumb after the Doc opened.",
  unreachable: "Breadcrumb cannot reach the Doc. Reload the browser tab of the Doc, then try again.",
} as const;

/** Keep the line below the panel's sticky header. */
const TOP = 48;

/**
 * Where the panel sits on the screen, learned from real pointer movement (see meeting.ts). The panel's zoom is taken
 * as 1; the page measures its own.
 */
let panelMap = emptyMap;
const onPointer = (e: PointerEvent) => {
  panelMap = learn(panelMap, e.clientY, e.screenY, e.type === "pointerdown" || e.movementX !== 0 || e.movementY !== 0);
};
addEventListener("pointermove", onPointer, { capture: true, passive: true });
addEventListener("pointerdown", onPointer, { capture: true, passive: true });

/** The item's middle, kept below the panel's header. */
function middle(el: HTMLElement): number {
  const r = el.getBoundingClientRect();
  return Math.max(TOP, Math.min(innerHeight - 4, r.top + r.height / 2));
}

function heightOf(el: HTMLElement): LineHeight {
  const y = middle(el);
  const top = topOf(panelMap, 1);
  return { screenY: top === null ? null : Math.round(top + y), fromBottom: Math.round(innerHeight - y), dpr: devicePixelRatio };
}

/**
 * Clicking a question or a paste highlights its passage in the Doc and joins the two with a line, drawn in two halves
 * that meet at the panel's edge: the page draws from the passage to its right edge, the panel from its left edge to
 * the item. Clicking the item again, Escape, or a click in the Doc puts it away.
 */
export function usePointer(bridge: Bridge, tabId: number, docsTab: string | null) {
  const [active, setActive] = useState<{ id: string; el: HTMLElement; shown: boolean; tone: LocateTarget["tone"] } | null>(null);
  const [note, setNote] = useState<{ id: string; message: string } | null>(null);
  const current = useRef(active);
  current.current = active;

  const putAway = useCallback(() => {
    if (current.current) void bridge.request(tabId, { type: "bc:clear" }).catch(() => {});
    setActive(null);
  }, [bridge, tabId]);

  const onLocate = useCallback(
    async (target: LocateTarget, el: HTMLElement) => {
      setNote(null);
      if (current.current?.id === target.id) return putAway();
      setActive({ id: target.id, el, shown: false, tone: target.tone });
      const settle = (shown: boolean, message?: string) => {
        setActive((a) => (a?.id !== target.id ? a : shown ? { ...a, shown } : null));
        if (message) setNote({ id: target.id, message });
      };
      try {
        const { quote, from, to, total, tone, parts, landmarks } = target;
        const result = await bridge.request(tabId, {
          type: "bc:highlight",
          quote,
          from,
          to,
          total,
          docsTab,
          at: heightOf(el),
          ...(tone ? { tone } : {}),
          ...(parts?.length ? { parts } : {}),
          ...(landmarks ? { landmarks } : {}),
        });
        // A newer request, or the reader in the Doc, stopped this search: the panel already moved on.
        if (result.reason === "superseded") return;
        settle(result.found, result.found ? undefined : NOTES[result.reason ?? "missing"]);
      } catch {
        settle(false, NOTES.unreachable);
      }
    },
    [bridge, tabId, docsTab, putAway],
  );

  // The reader put the highlight away in the Doc.
  useEffect(() => bridge.onPageEvent((e) => e.type === "bc:cleared" && setActive(null)), [bridge]);

  // Escape in the panel puts it away too (an open tip or dialog takes Escape first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && current.current && putAway();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [putAway]);

  // Closing the panel, or moving to another Doc or Docs tab, takes the highlight off the page.
  useEffect(() => {
    const leave = () => {
      if (current.current) void bridge.request(tabId, { type: "bc:clear" }).catch(() => {});
    };
    addEventListener("pagehide", leave);
    return () => {
      removeEventListener("pagehide", leave);
      leave();
      setActive(null);
      setNote(null);
    };
  }, [bridge, tabId, docsTab]);

  const onMove = useCallback((at: LineHeight) => void bridge.request(tabId, { type: "bc:line", at }).catch(() => {}), [bridge, tabId]);

  const locate: LocateProps = { onLocate: (t, el) => void onLocate(t, el), activeId: active?.id ?? null, note };
  const line: ReactNode = active?.shown ? <LinkLine target={active.el} tone={active.tone} onMove={onMove} onLost={putAway} /> : null;
  return { locate, line, announcement: note?.message ?? "" };
}

/** The panel's half of the line: from the panel's left edge to the item, following it as the panel scrolls. */
function LinkLine({
  target,
  tone,
  onMove,
  onLost,
}: {
  target: HTMLElement;
  tone: LocateTarget["tone"];
  onMove: (at: LineHeight) => void;
  onLost: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    let last = "";
    const update = () => {
      frame = 0;
      if (!target.isConnected) return onLost();
      const line = ref.current;
      if (line) {
        line.style.top = `${middle(target)}px`;
        line.style.width = `${Math.max(0, target.getBoundingClientRect().left)}px`;
      }
      const at = heightOf(target);
      const key = `${at.screenY}/${at.fromBottom}`;
      if (key !== last) {
        last = key;
        onMove(at);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", schedule, true);
    addEventListener("resize", schedule);
    // The pointer can teach the panel where it sits after the line is drawn: send the corrected height then.
    addEventListener("pointermove", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", schedule, true);
      removeEventListener("resize", schedule);
      removeEventListener("pointermove", schedule);
    };
  }, [target, onMove, onLost]);
  return <div ref={ref} className={tone ? `sp-link sp-link-${tone}` : "sp-link"} aria-hidden="true" />;
}
