import { useId } from "react";
import type { Perspective } from "@breadcrumb/gdocs";
import { InfoTip } from "@breadcrumb/ui";

interface Props {
  value: Perspective;
  /** What Breadcrumb would choose on its own. */
  automatic: Perspective;
  /** True when the user picked the view themselves. */
  chosen: boolean;
  /** The signed-in user's share of this tab's text, or null if Breadcrumb can't tell who's signed in. */
  share: number | null;
  /** How to refer to what's being viewed: "Doc", or "tab" when the Doc has several Docs tabs. */
  scope: "tab" | "Doc";
  onChange: (value: Perspective | null) => void;
}

const LABEL: Record<Perspective, string> = { writer: "Writer", reviewer: "Reviewer" };

/** Why Breadcrumb chose what it did, as a clause that completes "…because …". */
function because(share: number | null, scope: "tab" | "Doc"): string {
  if (share === null) return "Breadcrumb cannot tell which Google account you use";
  if (share === 0) return `you did not add text to this ${scope}`;
  return `you added ${share < 0.01 ? "under 1%" : `${Math.round(share * 100)}%`} of the text in this ${scope}`;
}

/**
 * Lets the user correct Breadcrumb's guess about whether they're the writer or a reviewer.
 * Changes wording and editing controls only; the data shown is the same either way.
 */
export function ViewAsSwitch({ value, automatic, chosen, share, scope, onChange }: Props) {
  const name = useId();
  const legendId = useId();
  const reason = chosen
    ? ["You chose this view.", `The automatic choice is ${LABEL[automatic]}, because ${because(share, scope)}.`]
    : [`Breadcrumb chose this view because ${because(share, scope)}.`];
  return (
    // The fieldset is named by the legend's text only, not by the ⓘ button inside the legend.
    <fieldset className="sp-viewas" aria-labelledby={legendId} data-tour="view-as">
      <legend>
        <span id={legendId}>View as</span>
        <InfoTip label="Why this view" tip={[...reason, "Both views show the same data."]} />
      </legend>
      <div className="sp-segments">
        {(["writer", "reviewer"] as const).map((p) => (
          <label key={p} className="sp-segment">
            <input type="radio" name={name} value={p} checked={value === p} onChange={() => onChange(p === automatic ? null : p)} />
            <span>{LABEL[p]}</span>
          </label>
        ))}
      </div>
      {chosen && (
        <button type="button" className="link-button sp-viewas-reset" onClick={() => onChange(null)}>
          Use automatic view
        </button>
      )}
    </fieldset>
  );
}
