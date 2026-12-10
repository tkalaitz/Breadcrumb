import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TourStep } from "./tourSteps";

/** Space between the spotlight and the part it lights, and between the spotlight and the card. */
const PAD = 6;
const GAP = 10;
const EDGE = 12;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const targetOf = (step: TourStep) => document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);

/**
 * A first-run tour: a spotlight on one part of the panel at a time, with a card that says what it is. While it runs,
 * the panel behind it is inert, so the tour is a proper modal dialog for keyboards and screen readers.
 * Keys: Right for next, Left for back, Escape to skip. Next has the focus, so Enter and Space go on too.
 */
export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const shown = useMemo(() => steps.filter((s) => targetOf(s)), [steps]);
  const [index, setIndex] = useState(0);
  // Screen readers read the first step when the tour opens. After that, focus stays on Next, so each new step is
  // spoken from a live region instead (WCAG 4.1.3).
  const [moved, setMoved] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [cardHeight, setCardHeight] = useState(180);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const step = shown[index];
  const last = index === shown.length - 1;

  // The panel behind the tour can't be reached while it runs; focus returns to where it was afterwards.
  // A layout effect, declared first, so it notes the focus before the step below moves it to Next.
  useLayoutEffect(() => {
    const panel = document.querySelector<HTMLElement>(".sp");
    const before = document.activeElement as HTMLElement | null;
    if (panel) panel.inert = true;
    return () => {
      if (panel) panel.inert = false;
      before?.focus?.();
    };
  }, []);

  // Bring the part into view and follow it while the panel scrolls there.
  useLayoutEffect(() => {
    if (!step) return;
    const el = targetOf(step);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    let frame = 0;
    const began = performance.now();
    const follow = () => {
      setRect(el.getBoundingClientRect());
      if (performance.now() - began < 600) frame = requestAnimationFrame(follow);
    };
    follow();
    // Polling for new revisions can re-render the part, so look it up again each time.
    const measure = () => setRect((targetOf(step) ?? el).getBoundingClientRect());
    addEventListener("scroll", measure, true);
    addEventListener("resize", measure);
    next.current?.focus();
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", measure, true);
      removeEventListener("resize", measure);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (card.current) setCardHeight(card.current.offsetHeight);
  }, [index, rect?.width]);

  useEffect(() => {
    if (!step) onClose();
  }, [step, onClose]);
  if (!step) return null;

  const go = (to: number) => {
    if (to >= shown.length) return onClose();
    setIndex(Math.max(0, to));
    setMoved(true);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowRight") go(index + 1);
    else if (e.key === "ArrowLeft") go(index - 1);
    else return;
    e.preventDefault();
  };

  // The spotlight stays on screen even when the part is taller than the panel.
  const spot = rect && {
    top: Math.max(3, rect.top - PAD),
    left: Math.max(3, rect.left - PAD),
    right: Math.min(innerWidth - 3, rect.right + PAD),
    bottom: Math.min(innerHeight - 3, rect.bottom + PAD),
  };
  const width = Math.min(340, innerWidth - EDGE * 2);
  const left = (innerWidth - width) / 2;
  let top = innerHeight - cardHeight - EDGE;
  let side: "below" | "above" | "inside" = "inside";
  if (spot && spot.bottom + GAP + cardHeight <= innerHeight - EDGE) {
    top = spot.bottom + GAP;
    side = "below";
  } else if (spot && spot.top - GAP - cardHeight >= EDGE) {
    top = spot.top - GAP - cardHeight;
    side = "above";
  }
  const pointerX = spot ? Math.min(Math.max((spot.left + spot.right) / 2 - left, 16), width - 16) : width / 2;

  return createPortal(
    <div className="tour">
      {/* Clicks outside the card do nothing: the tour ends only by its own buttons or Escape. */}
      <div className="tour-scrim" />
      {spot && <div className="tour-spot" style={{ top: spot.top, left: spot.left, width: spot.right - spot.left, height: spot.bottom - spot.top }} />}
      <div
        ref={card}
        className={`tour-card tour-${side}`}
        style={{ top, left, width }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={onKeyDown}
      >
        {side !== "inside" && <span className="tour-pointer" style={{ left: pointerX }} aria-hidden="true" />}
        <div className="tour-step" key={index}>
          <div className="tour-head">
            <span className="tour-count">
              {index + 1} of {shown.length}
            </span>
            <button type="button" className="tour-close" onClick={onClose} aria-label="Skip the tour">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <h2 id={titleId} className="tour-title">
            {step.title}
          </h2>
          <p id={bodyId} className="tour-body">
            {step.body}
          </p>
        </div>
        <span className="sr-only" aria-live="polite">
          {moved ? `Step ${index + 1} of ${shown.length}. ${step.title}. ${step.body}` : ""}
        </span>
        <div className="tour-foot">
          <span className="tour-dots" aria-hidden="true">
            {shown.map((s, k) => (
              <i key={s.target} className={k === index ? "is-current" : k < index ? "is-done" : ""} />
            ))}
          </span>
          {index > 0 && (
            <button type="button" className="link-button" onClick={() => go(index - 1)}>
              Back
            </button>
          )}
          <button ref={next} type="button" className="button button-primary button-small" onClick={() => go(index + 1)}>
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
