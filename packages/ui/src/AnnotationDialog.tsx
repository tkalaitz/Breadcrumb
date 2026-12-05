import { useEffect, useState } from "react";
import { ANNOTATION_KINDS, type Annotation } from "@breadcrumb/protocol";
import { Dialog } from "./Dialog";
import type { TipContent } from "./Tooltip";
import { ANNOTATION_KIND_INFO } from "./sources";

export interface AnnotationTarget {
  seqs: [number, number];
  title: string;
  detail: string;
  suggested?: Annotation["kind"];
  existing?: Annotation;
}

interface Props {
  target: AnnotationTarget | null;
  onSave: (annotation: Annotation) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  /** Where the context is saved and who sees it. */
  about: TipContent;
  /** Set when someone else wrote the comment: it opens to read, since only its author can change it. */
  lockedBy?: string | undefined;
}

export function AnnotationDialog({ target, onSave, onRemove, onClose, about, lockedBy }: Props) {
  const [kind, setKind] = useState<Annotation["kind"]>("quotation");
  const [note, setNote] = useState("");
  const [citation, setCitation] = useState("");

  useEffect(() => {
    if (!target) return;
    setKind(target.existing?.kind ?? target.suggested ?? "quotation");
    setNote(target.existing?.note ?? "");
    setCitation(target.existing?.citation ?? "");
  }, [target]);

  const save = () => {
    if (!target) return;
    const annotation: Annotation = {
      id: target.existing?.id ?? crypto.randomUUID(),
      kind,
      seqs: target.seqs,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(kind === "quotation" && citation.trim() ? { citation: citation.trim() } : {}),
    };
    onSave(annotation);
    onClose();
  };

  return (
    <Dialog
      open={target !== null}
      title={lockedBy ? `Comment from ${lockedBy}` : target?.existing ? "Edit comment" : "Add comment"}
      tip={about}
      tipLabel="Who sees this comment"
      onClose={onClose}
    >
      {target && lockedBy && target.existing && (
        <div className="stack">
          <div className="annotation-target">
            <strong>{target.title}</strong>
            <span className="muted">{target.detail}</span>
          </div>
          <dl className="annotation-read">
            <dt>What is this?</dt>
            <dd>{ANNOTATION_KIND_INFO[target.existing.kind].label}</dd>
            {target.existing.citation && (
              <>
                <dt>Source</dt>
                <dd>{target.existing.citation}</dd>
              </>
            )}
            {target.existing.note && (
              <>
                <dt>Note</dt>
                <dd>{target.existing.note}</dd>
              </>
            )}
          </dl>
          <p className="muted">Only {lockedBy} can change this comment. To answer it, reply to it in the Doc's comments in Google Docs.</p>
          <div className="dialog-actions">
            <span className="spacer" />
            <button type="button" className="button" onClick={onClose} data-autofocus="">
              Close
            </button>
          </div>
        </div>
      )}
      {target && !lockedBy && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="annotation-target">
            <strong>{target.title}</strong>
            <span className="muted">{target.detail}</span>
          </div>
          <fieldset className="choice-list">
            <legend>What is this?</legend>
            {ANNOTATION_KINDS.map((k) => (
              <label key={k} className="choice">
                <input
                  type="radio"
                  name="kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-autofocus={kind === k ? "" : undefined}
                />
                <span>
                  <span className="choice-label">{ANNOTATION_KIND_INFO[k].label}</span>
                  <span className="choice-hint">{ANNOTATION_KIND_INFO[k].hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {kind === "quotation" && (
            <label className="field">
              <span>Source</span>
              <input value={citation} onChange={(e) => setCitation(e.target.value)} placeholder="Author, title, page" />
            </label>
          )}
          <label className="field">
            <span>Note {kind !== "other" && <span className="muted">(optional)</span>}</span>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required={kind === "other"} />
          </label>
          <div className="dialog-actions">
            {target.existing && (
              <button
                type="button"
                className="button button-quiet"
                onClick={() => {
                  onRemove(target.existing!.id);
                  onClose();
                }}
              >
                Remove
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-primary">
              Save
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
