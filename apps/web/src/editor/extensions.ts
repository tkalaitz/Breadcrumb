import { getSchema, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import Typography from "@tiptap/extension-typography";
import { TableKit } from "@tiptap/extension-table";
import { Node as PMNode } from "@tiptap/pm/model";
import { replay, type EditEvent } from "@breadcrumb/protocol";
import { project } from "../capture/projection";

/**
 * Everything that defines the document: its nodes, marks and attributes, plus typing conveniences.
 * Capture and display-only extensions are added by the editor.
 */
export function documentExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      codeBlock: false,
      code: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https", HTMLAttributes: { rel: "noopener noreferrer nofollow" } },
    }),
    Highlight,
    Subscript,
    Superscript,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    TableKit.configure({ table: { resizable: false } }),
    // Smart quotes, apostrophes, dashes and ellipses only. Symbol shortcuts like 1/2 → ½ surprise writers.
    Typography.configure({
      leftArrow: false,
      rightArrow: false,
      copyright: false,
      trademark: false,
      servicemark: false,
      registeredTrademark: false,
      oneHalf: false,
      oneQuarter: false,
      threeQuarters: false,
      plusMinus: false,
      notEqual: false,
      laquo: false,
      raquo: false,
      multiplication: false,
      superscriptTwo: false,
      superscriptThree: false,
    }),
  ];
}

const schema = getSchema(documentExtensions());

/** A plain document whose projection is exactly `text`: one paragraph per line. */
export function textToDoc(text: string): JSONContent {
  return {
    type: "doc",
    content: text.split("\n").map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" })),
  };
}

/**
 * The content to open a draft with. The event history is the source of truth: if the saved rich document
 * doesn't match it (for example after an interrupted save), the text is rebuilt from the history.
 */
export function reconcileDraft(doc: JSONContent | null, events: readonly EditEvent[]): { content: JSONContent | null; restored: boolean } {
  const text = replay(events);
  if (doc) {
    try {
      if (project(PMNode.fromJSON(schema, doc)).text === text) return { content: doc, restored: false };
    } catch {
      /* fall through to rebuilding */
    }
  }
  if (!events.length) return { content: null, restored: false };
  return { content: textToDoc(text), restored: true };
}
