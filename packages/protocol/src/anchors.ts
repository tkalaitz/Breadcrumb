import type { CommentAnchor } from "./schema";

export type TextAnchor = Extract<CommentAnchor, { type: "text" }>;

/** A W3C TextQuoteSelector-style anchor with a position hint, so it can re-attach after the text changes. */
export function makeTextAnchor(text: string, from: number, to: number, context = 32): TextAnchor {
  return {
    type: "text",
    quote: text.slice(from, to),
    prefix: text.slice(Math.max(0, from - context), from),
    suffix: text.slice(to, to + context),
    from,
    to,
  };
}
