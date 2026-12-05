import { decodeComment, encodeComment, sharedId, type SharedComment } from "./format";
import { CommentsError, type CommentsAccount, type CommentsService } from "./service";

/**
 * Google Docs comments for the simulated Doc (npm run dev). Every preview mode (writer, ?as=reviewer) reads the same
 * comments from localStorage, the way every account sees the same comments in Google Docs.
 * ?comments=off: Breadcrumb without Google comments set up. ?comments=fail: Google refuses every request.
 */
const KEY = "bc:fixture:comments";
const SIGNED = "bc:fixture:account";

interface Stored {
  commentId: string;
  content: string;
  author: string;
  createdAt: number;
  resolved?: boolean;
  replies?: SharedComment["replies"];
}

export function fakeComments(as: string | null): CommentsService | null {
  const mode = new URLSearchParams(location.search).get("comments");
  if (mode === "off") return null;
  const me: CommentsAccount = as === "reviewer" ? { name: "Ada Reviewer", email: "reviewer@example.edu" } : { name: "Sam Writer", email: "writer@example.edu" };
  const signedKey = `${SIGNED}:${as ?? "writer"}`;
  const read = (): Stored[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
  const write = (all: Stored[]) => localStorage.setItem(KEY, JSON.stringify(all));
  const wait = () => new Promise((r) => setTimeout(r, 150));
  const check = async () => {
    await wait();
    if (!localStorage.getItem(signedKey)) throw new CommentsError("signed-out", "Connect your Google account again.");
    if (mode === "fail") throw new CommentsError("no-doc", `${me.email} can't comment on this Doc. Connect the account that you use in this Doc, or ask the Doc's owner for access.`);
  };
  const toShared = (s: Stored): SharedComment | null => {
    const d = decodeComment(s.content);
    if (!d) return null;
    return {
      commentId: s.commentId,
      tab: d.tab,
      annotation: { id: sharedId(s.commentId), kind: d.kind, seqs: d.seqs, ...(d.note ? { note: d.note } : {}), ...(d.citation ? { citation: d.citation } : {}) },
      about: d.about,
      author: s.author,
      mine: s.author === me.name,
      createdAt: s.createdAt,
      resolved: Boolean(s.resolved),
      replies: s.replies ?? [],
    };
  };
  return {
    account: async () => (localStorage.getItem(signedKey) ? me : null),
    async signIn() {
      await wait();
      localStorage.setItem(signedKey, "1");
      return me;
    },
    async signOut() {
      localStorage.removeItem(signedKey);
    },
    async list() {
      await check();
      return read().map(toShared).filter((c): c is SharedComment => c !== null);
    },
    async create(_docId, tab, annotation, about) {
      await check();
      const s: Stored = { commentId: crypto.randomUUID().slice(0, 8), content: encodeComment(tab, annotation, about), author: me.name, createdAt: Date.now() };
      write([...read(), s]);
      return toShared(s)!;
    },
    async update(_docId, commentId, tab, annotation, about) {
      await check();
      const all = read();
      const s = all.find((x) => x.commentId === commentId);
      if (!s || s.author !== me.name) throw new CommentsError("other", "Only the person who wrote a comment can change it.");
      s.content = encodeComment(tab, annotation, about);
      write(all);
      return toShared(s)!;
    },
    async remove(_docId, commentId) {
      await check();
      write(read().filter((x) => x.commentId !== commentId || x.author !== me.name));
    },
  };
}
