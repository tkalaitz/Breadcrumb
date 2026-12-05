/// <reference types="chrome" />
import type { Annotation } from "@breadcrumb/protocol";
import { decodeComment, encodeComment, sharedId, type CommentAbout, type SharedComment } from "./format";
import { CommentsError, type CommentsAccount, type CommentsService } from "./service";

/**
 * Google Docs comments through the Google Drive API. The person chooses a Google account in Google's own window
 * (chrome.identity.launchWebAuthFlow), and Breadcrumb keeps the access token only until the browser closes
 * (chrome.storage.session). When it runs out, Breadcrumb asks Google for a new one without showing anything.
 *
 * Comments on any Doc the person can open need the full Drive scope: Google has no narrower scope for comments.
 * Breadcrumb uses it only for the calls in this file.
 */

export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";
const SCOPE = "https://www.googleapis.com/auth/drive";
const API = "https://www.googleapis.com/drive/v3";
const ACCOUNT_KEY = "bc:google-account";
const TOKEN_KEY = "bc:google-token";
const FIELDS = "id,content,createdTime,resolved,deleted,author(displayName,me),replies(content,createdTime,deleted,author(displayName))";

interface DriveComment {
  id: string;
  content?: string;
  createdTime?: string;
  resolved?: boolean;
  deleted?: boolean;
  author?: { displayName?: string; me?: boolean };
  replies?: { content?: string; createdTime?: string; deleted?: boolean; author?: { displayName?: string } }[];
}

/** A Drive comment as Breadcrumb shows it, or null if Breadcrumb didn't write it. */
export function fromDrive(c: DriveComment): SharedComment | null {
  if (c.deleted || !c.content) return null;
  const d = decodeComment(c.content);
  if (!d) return null;
  const annotation: Annotation = {
    id: sharedId(c.id),
    kind: d.kind,
    seqs: d.seqs,
    ...(d.note ? { note: d.note } : {}),
    ...(d.citation ? { citation: d.citation } : {}),
  };
  return {
    commentId: c.id,
    tab: d.tab,
    annotation,
    about: d.about,
    author: c.author?.displayName ?? "Someone",
    mine: Boolean(c.author?.me),
    createdAt: Date.parse(c.createdTime ?? "") || 0,
    resolved: Boolean(c.resolved),
    replies: (c.replies ?? [])
      .filter((r) => !r.deleted && r.content)
      .map((r) => ({ author: r.author?.displayName ?? "Someone", text: r.content!, createdAt: Date.parse(r.createdTime ?? "") || 0 })),
  };
}

async function storedAccount(): Promise<CommentsAccount | null> {
  return ((await chrome.storage.local.get(ACCOUNT_KEY))[ACCOUNT_KEY] as CommentsAccount | undefined) ?? null;
}

/** Opens Google's sign-in (interactive), or asks for a token silently with the account chosen before. */
async function authorize(interactive: boolean, loginHint?: string): Promise<string> {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    response_type: "token",
    redirect_uri: chrome.identity.getRedirectURL(),
    scope: SCOPE,
    include_granted_scopes: "true",
    prompt: interactive ? "select_account consent" : "none",
    ...(loginHint ? { login_hint: loginHint } : {}),
  }).toString();
  let redirect: string | undefined;
  try {
    redirect = await chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive });
  } catch (err) {
    throw new CommentsError(
      "signed-out",
      interactive ? "Google did not connect Breadcrumb. Try again." : `Connect your Google account again. (${err instanceof Error ? err.message : String(err)})`,
    );
  }
  const answer = new URLSearchParams(new URL(redirect ?? "").hash.slice(1));
  const token = answer.get("access_token");
  if (!token) throw new CommentsError("signed-out", interactive ? "Google did not connect Breadcrumb. Try again." : "Connect your Google account again.");
  const seconds = Number(answer.get("expires_in") ?? 3600);
  await chrome.storage.session.set({ [TOKEN_KEY]: { token, expires: Date.now() + (seconds - 60) * 1000 } });
  return token;
}

async function token(): Promise<string> {
  const saved = (await chrome.storage.session.get(TOKEN_KEY))[TOKEN_KEY] as { token: string; expires: number } | undefined;
  if (saved && saved.expires > Date.now()) return saved.token;
  const account = await storedAccount();
  if (!account) throw new CommentsError("signed-out", "Connect your Google account to share comments.");
  return authorize(false, account.email);
}

async function drive<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${await token()}` },
  });
  if (res.status === 401 && !retried) {
    await chrome.storage.session.remove(TOKEN_KEY);
    return drive(path, init, true);
  }
  if (res.status === 401) throw new CommentsError("signed-out", "Connect your Google account again.");
  if (res.status === 403 || res.status === 404) {
    const account = await storedAccount();
    throw new CommentsError(
      "no-doc",
      `${account?.email ?? "The connected Google account"} can't comment on this Doc. Connect the account that you use in this Doc, or ask the Doc's owner for access.`,
    );
  }
  if (!res.ok) throw new CommentsError("other", `Google Docs did not answer (error ${res.status}). Try again in a moment.`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

function saved(c: DriveComment): SharedComment {
  const shared = fromDrive(c);
  if (!shared) throw new CommentsError("other", "Google Docs saved the comment in a form Breadcrumb can't read.");
  return shared;
}

export const googleComments: CommentsService = {
  account: storedAccount,

  async signIn() {
    const t = await authorize(true);
    const res = await fetch(`${API}/about?fields=user(displayName,emailAddress)`, { headers: { Authorization: `Bearer ${t}` } });
    if (!res.ok) throw new CommentsError("other", "Google did not say which account you chose. Try again.");
    const { user } = (await res.json()) as { user: { displayName?: string; emailAddress?: string } };
    const account = { name: user.displayName ?? user.emailAddress ?? "", email: user.emailAddress ?? "" };
    await chrome.storage.local.set({ [ACCOUNT_KEY]: account });
    return account;
  },

  async signOut() {
    const saved = (await chrome.storage.session.get(TOKEN_KEY))[TOKEN_KEY] as { token: string } | undefined;
    await chrome.storage.session.remove(TOKEN_KEY);
    await chrome.storage.local.remove(ACCOUNT_KEY);
    // Also tell Google to forget Breadcrumb's access, so the next sign-in asks again.
    if (saved) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(saved.token)}`, { method: "POST" }).catch(() => {});
  },

  async list(docId) {
    const out: SharedComment[] = [];
    let page: string | undefined;
    do {
      const q = new URLSearchParams({ fields: `nextPageToken,comments(${FIELDS})`, pageSize: "100", ...(page ? { pageToken: page } : {}) });
      const res = await drive<{ comments?: DriveComment[]; nextPageToken?: string }>(`/files/${encodeURIComponent(docId)}/comments?${q}`);
      for (const c of res.comments ?? []) {
        const shared = fromDrive(c);
        if (shared) out.push(shared);
      }
      page = res.nextPageToken;
    } while (page);
    return out;
  },

  async create(docId, tab, annotation, about) {
    const c = await drive<DriveComment>(`/files/${encodeURIComponent(docId)}/comments?fields=${encodeURIComponent(FIELDS)}`, {
      method: "POST",
      body: JSON.stringify({ content: encodeComment(tab, annotation, about) }),
    });
    return saved(c);
  },

  async update(docId, commentId, tab, annotation, about) {
    const c = await drive<DriveComment>(`/files/${encodeURIComponent(docId)}/comments/${encodeURIComponent(commentId)}?fields=${encodeURIComponent(FIELDS)}`, {
      method: "PATCH",
      body: JSON.stringify({ content: encodeComment(tab, annotation, about) }),
    });
    return saved(c);
  },

  async remove(docId, commentId) {
    await drive<void>(`/files/${encodeURIComponent(docId)}/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" });
  },
};
