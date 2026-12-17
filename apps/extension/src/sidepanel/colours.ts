import { useCallback, useEffect, useRef, useState } from "react";
import type { ColourDocProps, DocColourPart } from "@breadcrumb/ui";
import type { Bridge } from "./bridge";

const NOTES = {
  "other-tab": "The Doc shows a different Docs tab. Breadcrumb colours the tab chosen above.",
  reload: "Reload the browser tab of the Doc to use this. You installed or updated Breadcrumb after the Doc opened.",
  unreachable: "Breadcrumb cannot reach the Doc. Reload the browser tab of the Doc, then try again.",
} as const;

/**
 * The switch that colours the whole Doc by where its text came from. While it's on, the panel sends the Docs tab's
 * text and its untyped pieces to the page, and sends them again when they change; the page does the finding and the
 * drawing (painted.ts). Turning it off, closing the panel or moving to another Doc takes the colours off.
 */
export function useDocColours(bridge: Bridge, tabId: number, docsTab: string | null): ColourDocProps {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const sent = useRef(false);

  const off = useCallback(() => {
    if (sent.current) void bridge.request(tabId, { type: "bc:sources-off" }).catch(() => {});
    sent.current = false;
  }, [bridge, tabId]);

  const onToggle = useCallback(
    (next: boolean) => {
      setNote(null);
      setOn(next);
      if (!next) off();
    },
    [off],
  );

  const onSources = useCallback(
    (text: string, parts: readonly DocColourPart[]) => {
      sent.current = true;
      bridge
        .request(tabId, { type: "bc:sources", docsTab, text, parts })
        .then((r) => setNote(r.shown ? null : NOTES[r.reason ?? "reload"]))
        .catch(() => setNote(NOTES.unreachable));
    },
    [bridge, tabId, docsTab],
  );

  // Moving to another Doc takes the colours off that page; closing the panel takes them off too.
  useEffect(() => {
    addEventListener("pagehide", off);
    return () => {
      removeEventListener("pagehide", off);
      off();
    };
  }, [off]);

  return { on, note, onToggle, onSources };
}
