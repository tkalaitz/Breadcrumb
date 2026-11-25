import { useEffect, useRef, useState } from "react";
import type { Bridge } from "./bridge";

/**
 * Writer's view only: invite a reviewer through the Doc's own Share box. Google shows a Doc's edit history only to
 * people who can edit it, so the one setting that matters is Editor access. Breadcrumb opens the box and says so; it
 * never shares anything itself.
 */
export function InviteReviewer({ bridge, tabId }: { bridge: Bridge; tabId: number }) {
  const [state, setState] = useState<{ opened: boolean; summary: string | null } | null>(null);
  const link = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  // After "Done", the focus goes back to the link, not to the top of the panel.
  useEffect(() => {
    if (!state && closing.current) link.current?.focus();
    closing.current = false;
  }, [state]);
  const done = () => {
    closing.current = true;
    setState(null);
  };

  const invite = async () => {
    try {
      setState(await bridge.request(tabId, { type: "bc:share" }));
    } catch {
      setState({ opened: false, summary: null });
    }
  };

  if (!state) {
    return (
      <button ref={link} type="button" className="button button-small sp-invite-button" onClick={() => void invite()} data-tour="invite">
        {/* A person with a plus: someone to add to the Doc. */}
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="6.5" cy="5.5" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M1.8 13.5c.5-2.4 2.4-3.8 4.7-3.8s4.2 1.4 4.7 3.8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M13 4.2v4M11 6.2h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        Invite a reviewer
      </button>
    );
  }

  return (
    <div className="sp-invite" role="region" aria-label="Invite a reviewer">
      <p role="status">
        {state.opened ? "The Share box of the Doc is open." : "Click Share at the top right of the Doc."}
        {state.summary && ` Who can open the Doc now: ${state.summary}.`}
      </p>
      <ol>
        <li>Type the email address of your reviewer.</li>
        <li>
          Set their access to <strong>Editor</strong>. Google shows the edit history only to editors. Editors can also change
          the Doc.
        </li>
        <li>
          Click <strong>Send</strong>.
        </li>
      </ol>
      <p>Your reviewer then installs Breadcrumb and opens this Doc. Breadcrumb shows them the reviewer's view.</p>
      <div className="sp-invite-actions">
        <button type="button" className="link-button" onClick={() => void invite()}>
          Open the Share box again
        </button>
        <button type="button" className="link-button" onClick={done}>
          Done
        </button>
      </div>
    </div>
  );
}
