import { useId } from "react";
import type { Perspective } from "@breadcrumb/gdocs";

interface Props {
  value: Perspective;
  /** What Breadcrumb would choose on its own. */
  automatic: Perspective;
  /** True when the user picked the view themselves. */
  chosen: boolean;
  /** The signed-in user's share of this tab's text, or null if Breadcrumb can't tell who's signed in. */
  share: number | null;
  onChange: (value: Perspective | null) => void;
}

const LABEL: Record<Perspective, string> = { writer: "Writer", reviewer: "Reviewer" };

function reason(share: number | null): string {
  if (share === null) return "Breadcrumb couldn't tell which account you're signed in with.";
  if (share === 0) return "You haven't written anything in this tab.";
  return `You wrote ${share < 0.01 ? "under 1%" : `${Math.round(share * 100)}%`} of this tab.`;
}

/**
 * Lets the user correct Breadcrumb's guess about whether they're the writer or a reviewer.
 * Changes wording and editing controls only; the data shown is the same either way.
 */
export function ViewAsSwitch({ value, automatic, chosen, share, onChange }: Props) {
  const name = useId();
  return (
    <fieldset className="sp-viewas">
      <legend>View as</legend>
      <div className="sp-segments">
        {(["writer", "reviewer"] as const).map((p) => (
          <label key={p} className="sp-segment">
            <input type="radio" name={name} value={p} checked={value === p} onChange={() => onChange(p === automatic ? null : p)} />
            <span>{LABEL[p]}</span>
          </label>
        ))}
      </div>
      <p className="sp-viewas-note small muted" aria-live="polite">
        {chosen ? (
          <>
            You chose this view. Breadcrumb's guess was {LABEL[automatic].toLowerCase()}: {reason(share).toLowerCase()}{" "}
            <button type="button" className="link-button" onClick={() => onChange(null)}>
              Use automatic
            </button>
          </>
        ) : (
          <>Automatic. {reason(share)}</>
        )}
      </p>
    </fieldset>
  );
}
