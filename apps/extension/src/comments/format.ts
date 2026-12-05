import { ANNOTATION_KINDS, type Annotation } from "@breadcrumb/protocol";

/**
 * Breadcrumb's comments are saved as Google Docs comments on the Doc, so everyone who can see the Doc's comments
 * sees them, in Breadcrumb and in Google Docs. A comment's text must read well in Google Docs and still tell
 * Breadcrumb what it belongs to, so it ends with a short tag:
 *
 *   Quotation · Source: Smith 2020, p. 4
 *   These lines come from the article we read in class.
 *
 *   Breadcrumb comment on: Pasted from elsewhere, 3 Dec 2026, 14:02 – “The harbour was…”
 *   [breadcrumb t.0 120-120 quotation]
 *
 * Event numbers (120-120) come from the Doc's own edit history, so they are the same on every computer.
 */

/** The labels shown for each kind, as in the panel. Kept here so the text in Google Docs doesn't depend on the UI. */
export const KIND_LABEL: Record<Annotation["kind"], string> = {
  quotation: "Quotation",
  "my-own-notes": "My own notes",
  "assistive-tool": "Assistive tool",
  "ai-assisted": "AI-assisted",
  other: "Something else",
};

const ABOUT = "Breadcrumb comment on: ";
const TAG = /^\[breadcrumb (\S+) (\d+)-(\d+) ([a-z-]+)\]$/;
const SOURCE = " · Source: ";
const ABOUT_MAX = 140;

/** What a comment is about, in words: the panel's title and detail for the paste, session or passage. */
export interface CommentAbout {
  title: string;
  detail: string;
}

/** A Breadcrumb comment read back from Google Docs. */
export interface SharedComment {
  /** Google's comment ID. */
  commentId: string;
  /** The Docs tab the comment belongs to. */
  tab: string;
  /** The comment as the panel and the analysis use it. Its id is `gdoc:<commentId>`. */
  annotation: Annotation;
  /** "Breadcrumb comment on: …" without the prefix, for the report. */
  about: string;
  /** The Google account's name, as Google shows it. */
  author: string;
  /** Whether the connected account wrote it. Only its author can change or remove a comment. */
  mine: boolean;
  createdAt: number;
  /** Resolved in Google Docs. Breadcrumb still shows it: an explanation stays true after it is resolved. */
  resolved: boolean;
  /** Replies written in Google Docs. */
  replies: { author: string; text: string; createdAt: number }[];
}

export const sharedId = (commentId: string) => `gdoc:${commentId}`;
export const isShared = (annotation: Annotation) => annotation.id.startsWith("gdoc:");

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** The text of the Google Docs comment for an annotation. */
export function encodeComment(tab: string, annotation: Annotation, about: CommentAbout): string {
  const head = KIND_LABEL[annotation.kind] + (annotation.citation ? `${SOURCE}${oneLine(annotation.citation, 300)}` : "");
  const body = annotation.note?.trim() ? `${head}\n${annotation.note.trim()}` : head;
  const aboutLine = oneLine([about.title, about.detail].filter(Boolean).join(" – "), ABOUT_MAX);
  const [from, to] = annotation.seqs;
  return `${body}\n\n${ABOUT}${aboutLine}\n[breadcrumb ${tab} ${from}-${to} ${annotation.kind}]`;
}

/**
 * Reads a Google Docs comment back. Returns null for comments that Breadcrumb didn't write (their last line isn't a
 * Breadcrumb tag). Someone may have edited the comment in Google Docs: as long as the tag is there, the rest is
 * read as well as it can be, and anything that doesn't fit the usual first line becomes the note.
 */
export function decodeComment(content: string): { tab: string; seqs: [number, number]; kind: Annotation["kind"]; note?: string; citation?: string; about: string } | null {
  const lines = content.replace(/\r\n?/g, "\n").trimEnd().split("\n");
  const m = TAG.exec(lines.at(-1)?.trim() ?? "");
  if (!m) return null;
  const kind = m[4] as Annotation["kind"];
  if (!(ANNOTATION_KINDS as readonly string[]).includes(kind)) return null;
  const from = Number(m[2]);
  const to = Number(m[3]);
  if (to < from) return null;
  lines.pop();

  let about = "";
  let aboutAt = lines.length - 1;
  while (aboutAt >= 0 && !lines[aboutAt]!.startsWith(ABOUT)) aboutAt--;
  if (aboutAt >= 0) {
    about = lines[aboutAt]!.slice(ABOUT.length).trim();
    lines.splice(aboutAt);
  }
  const body = lines.join("\n").trim().split("\n");
  const first = body[0] ?? "";
  const label = KIND_LABEL[kind];
  let note: string;
  let citation: string | undefined;
  if (first === label || first.startsWith(label + SOURCE)) {
    if (first.startsWith(label + SOURCE)) citation = first.slice((label + SOURCE).length).trim() || undefined;
    note = body.slice(1).join("\n").trim();
  } else {
    note = body.join("\n").trim();
  }
  return { tab: m[1]!, seqs: [from, to], kind, about, ...(note ? { note } : {}), ...(citation ? { citation } : {}) };
}

/**
 * The comment to show for each target when several people commented on the same paste, session or passage: the
 * connected account's own first, then the earliest. The panel shows one comment per target; the report lists all.
 */
export function onePerTarget(comments: readonly SharedComment[]): SharedComment[] {
  const best = new Map<string, SharedComment>();
  for (const c of comments) {
    const key = `${c.tab} ${c.annotation.seqs[0]} ${c.annotation.seqs[1]}`;
    const prev = best.get(key);
    if (!prev || (c.mine && !prev.mine) || (c.mine === prev.mine && c.createdAt < prev.createdAt)) best.set(key, c);
  }
  return [...best.values()];
}
