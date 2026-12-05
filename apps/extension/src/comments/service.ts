import type { Annotation } from "@breadcrumb/protocol";
import type { CommentAbout, SharedComment } from "./format";

/** The Google account Breadcrumb uses for comments. */
export interface CommentsAccount {
  name: string;
  email: string;
}

/**
 * "signed-out": Breadcrumb has no access to Google any more (for example, the person signed out of Google or
 * removed Breadcrumb's access). "no-doc": the connected account can't see this Doc, or can't comment on it.
 */
export class CommentsError extends Error {
  override name = "CommentsError";
  constructor(
    readonly kind: "signed-out" | "no-doc" | "other",
    message: string,
  ) {
    super(message);
  }
}

/** Breadcrumb's comments, saved as Google Docs comments on the Doc. */
export interface CommentsService {
  /** The account connected in this browser, without asking Google. Null if none is. */
  account(): Promise<CommentsAccount | null>;
  /** Asks the person to choose a Google account and allow Breadcrumb to add comments. */
  signIn(): Promise<CommentsAccount>;
  signOut(): Promise<void>;
  /** Every Breadcrumb comment on the Doc, in every Docs tab. */
  list(docId: string): Promise<SharedComment[]>;
  create(docId: string, tab: string, annotation: Annotation, about: CommentAbout): Promise<SharedComment>;
  update(docId: string, commentId: string, tab: string, annotation: Annotation, about: CommentAbout): Promise<SharedComment>;
  remove(docId: string, commentId: string): Promise<void>;
}
