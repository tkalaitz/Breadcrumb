import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** One string per paragraph. */
export type TipContent = string | readonly string[];

const OPEN_DELAY_MS = 150;
const CLOSE_DELAY_MS = 100;
/** After one tip closes, the next one opens at once, so moving across several reads like one gesture. */
const WARM_MS = 400;
const GAP = 6;
const EDGE = 8;
let lastClosed = 0;

const canPopover = typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";

/** Below the trigger, or above it when there's no room below. Always inside the viewport. */
function place(tip: HTMLElement, anchor: HTMLElement) {
  const r = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = tip;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const left = Math.max(EDGE, Math.min(r.left + r.width / 2 - w / 2, vw - w - EDGE));
  let top = r.bottom + GAP;
  if (top + h > vh - EDGE && r.top - GAP - h >= EDGE) top = r.top - GAP - h;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

/**
 * Hover (mouse), focus (keyboard) or click (touch, or to keep it open) shows the tip. Escape, a click elsewhere
 * or moving away hides it. The tip renders in the top layer (Popover API), so panels, sticky headers and modal
 * dialogs can't clip or cover it. It's linked with aria-describedby, so screen readers read it with the trigger.
 */
function useTip(content: TipContent) {
  const id = useId();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const timer = useRef(0);

  const show = useCallback((delay: number) => {
    window.clearTimeout(timer.current);
    if (delay) timer.current = window.setTimeout(() => setOpen(true), delay);
    else setOpen(true);
  }, []);
  const hide = useCallback((delay = 0) => {
    window.clearTimeout(timer.current);
    const apply = () => {
      pinned.current = false;
      setOpen(false);
    };
    if (delay) timer.current = window.setTimeout(apply, delay);
    else apply();
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    const anchor = anchorRef.current;
    if (!open || !tip || !anchor) return;
    if (canPopover && !tip.matches(":popover-open")) tip.showPopover();
    place(tip, anchor);
    const reposition = () => place(tip, anchor);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Close only the tip, not a dialog or find bar behind it.
      e.preventDefault();
      e.stopPropagation();
      hide();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!anchor.contains(target) && !tip.contains(target)) hide();
    };
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      if (canPopover && tip.matches(":popover-open")) tip.hidePopover();
      lastClosed = Date.now();
    };
  }, [open, hide]);

  const anchorProps = {
    ref: anchorRef,
    type: "button" as const,
    "aria-describedby": id,
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") show(Date.now() - lastClosed < WARM_MS ? 0 : OPEN_DELAY_MS);
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && !pinned.current) hide(CLOSE_DELAY_MS);
    },
    onFocus: () => show(0),
    onBlur: () => hide(),
    onClick: () => {
      if (open && pinned.current) return hide();
      pinned.current = true;
      show(0);
    },
  };

  const paragraphs = typeof content === "string" ? [content] : content;
  const tip = (
    <span
      ref={tipRef}
      id={id}
      role="tooltip"
      className={open ? "tip tip-open" : "tip"}
      popover={canPopover ? "manual" : undefined}
      onPointerEnter={() => window.clearTimeout(timer.current)}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !pinned.current) hide(CLOSE_DELAY_MS);
      }}
    >
      {paragraphs.map((p, i) => (
        <span key={i} className="tip-p">
          {p}
        </span>
      ))}
    </span>
  );

  return { anchorProps, tip };
}

/** An ⓘ button that explains the thing next to it. */
export function InfoTip({ label, tip }: { label: string; tip: TipContent }) {
  const { anchorProps, tip: tipElement } = useTip(tip);
  return (
    <>
      <button {...anchorProps} className="info-tip" aria-label={label}>
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.3v3.9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
        </svg>
      </button>
      {tipElement}
    </>
  );
}

/** A term with a dotted underline that shows its definition. */
export function Term({ tip, children }: { tip: TipContent; children: ReactNode }) {
  const { anchorProps, tip: tipElement } = useTip(tip);
  return (
    <>
      <button {...anchorProps} className="term">
        {children}
      </button>
      {tipElement}
    </>
  );
}

/**
 * A heading with an optional ⓘ tip beside it (outside the heading, so the heading's accessible name stays short),
 * and an optional item at the far end of the row.
 */
export function TipHeading({
  as: Tag = "h3",
  id,
  className,
  tip,
  label,
  end,
  children,
}: {
  as?: "h1" | "h2" | "h3";
  id?: string;
  className?: string;
  tip?: TipContent | null | undefined;
  label?: string;
  end?: ReactNode;
  children: string;
}) {
  return (
    <div className="tip-heading">
      <Tag id={id} className={className}>
        {children}
      </Tag>
      {tip && <InfoTip label={label ?? `About ${children.toLowerCase()}`} tip={tip} />}
      {end && <span className="tip-heading-end">{end}</span>}
    </div>
  );
}
