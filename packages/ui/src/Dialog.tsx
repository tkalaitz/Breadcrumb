import { useEffect, useRef, type ReactNode } from "react";
import { TipHeading, type TipContent } from "./Tooltip";

/** Native modal dialog: focus trapping, Escape to close and inert background come from the browser. */
export function Dialog({
  open,
  title,
  tip,
  tipLabel,
  onClose,
  className = "dialog",
  children,
}: {
  open: boolean;
  title: string;
  /** An explanation in an ⓘ tip beside the title. */
  tip?: TipContent | undefined;
  tipLabel?: string | undefined;
  onClose: () => void;
  /** Classes for the dialog element: "dialog" plus any of its own. */
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Put focus where typing should start: an element marked data-autofocus, else the first control.
      requestAnimationFrame(() => {
        const target =
          d.querySelector<HTMLElement>("[data-autofocus]") ?? d.querySelector<HTMLElement>("input, textarea, select, button");
        target?.focus();
      });
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={className} aria-labelledby="dialog-title" onClose={onClose} onCancel={onClose}>
      {open && (
        <>
          <TipHeading as="h2" id="dialog-title" className="dialog-title" tip={tip} {...(tipLabel ? { label: tipLabel } : {})}>
            {title}
          </TipHeading>
          {children}
        </>
      )}
    </dialog>
  );
}
