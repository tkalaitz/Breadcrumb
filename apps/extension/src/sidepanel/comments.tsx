import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Annotation, EditEvent } from "@breadcrumb/protocol";
import { formatDateTime, InfoTip, plural, type TipContent } from "@breadcrumb/ui";
import { isShared, onePerTarget, type CommentAbout, type SharedComment } from "../comments/format";
import { CommentsError, type CommentsAccount, type CommentsService } from "../comments/service";
import { loadAllAnnotations, saveAnnotations, saveSharedComments } from "./store";

const POLL_MS = 30_000;

/**
 * The Doc's comments: Google Docs comments that Breadcrumb wrote (shared with everyone who can see the Doc's
 * comments), and comments saved only in this browser (written before a Google account was connected, or without one).
 */
export function useDocComments(service: CommentsService | null, docId: string) {
  const [account, setAccount] = useState<CommentsAccount | null | undefined>(service ? undefined : null);
  const [shared, setShared] = useState<SharedComment[]>([]);
  const [local, setLocal] = useState<Map<string, Annotation[]>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const docRef = useRef(docId);
  docRef.current = docId;

  const fail = useCallback((err: unknown) => {
    if (err instanceof CommentsError && err.kind === "signed-out") setAccount(null);
    setError(err instanceof Error ? err.message : String(err));
  }, []);

  const refresh = useCallback(async () => {
    if (!service || !(await service.account())) return;
    try {
      const list = await service.list(docId);
      if (docRef.current !== docId) return;
      setShared(list);
      setError(null);
      void saveSharedComments(docId, list);
    } catch (err) {
      fail(err);
    }
  }, [service, docId, fail]);

  useEffect(() => {
    setShared([]);
    setError(null);
    void loadAllAnnotations(docId).then(setLocal);
    if (!service) return;
    void service.account().then((a) => {
      setAccount(a);
      if (a) void refresh();
    });
    const poll = setInterval(() => document.visibilityState === "visible" && void refresh(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [service, docId, refresh]);

  const setLocalTab = (tab: string, list: Annotation[]) => {
    setLocal((prev) => new Map(prev).set(tab, list));
    void saveAnnotations(docId, tab, list);
  };

  const signIn = async () => {
    if (!service) return;
    setBusy(true);
    try {
      setAccount(await service.signIn());
      setError(null);
      await refresh();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!service) return;
    await service.signOut();
    setAccount(null);
    setShared([]);
    setError(null);
  };

  /** Saves a new or changed comment: in the Doc when an account is connected, otherwise in this browser. */
  const save = async (tab: string, annotation: Annotation, about: CommentAbout) => {
    const localList = local.get(tab) ?? [];
    const existingShared = shared.find((c) => c.annotation.id === annotation.id);
    if (service && account && (existingShared || !isShared(annotation))) {
      setBusy(true);
      try {
        if (existingShared) {
          const next = await service.update(docId, existingShared.commentId, tab, annotation, about);
          setShared((list) => list.map((c) => (c.commentId === next.commentId ? next : c)));
        } else {
          const next = await service.create(docId, tab, annotation, about);
          setShared((list) => [...list, next]);
          // A comment that was only in this browser moves to the Doc.
          if (localList.some((a) => a.id === annotation.id)) setLocalTab(tab, localList.filter((a) => a.id !== annotation.id));
        }
        setError(null);
        return;
      } catch (err) {
        fail(err);
        if (existingShared) return;
        // Not saved in the Doc: keep it in this browser, so nothing typed is lost.
      } finally {
        setBusy(false);
      }
    }
    setLocalTab(tab, [...localList.filter((a) => a.id !== annotation.id), annotation]);
  };

  const remove = async (tab: string, id: string) => {
    const existingShared = shared.find((c) => c.annotation.id === id);
    if (existingShared) {
      if (!service) return;
      setBusy(true);
      try {
        await service.remove(docId, existingShared.commentId);
        setShared((list) => list.filter((c) => c.commentId !== existingShared.commentId));
        setError(null);
      } catch (err) {
        fail(err);
      } finally {
        setBusy(false);
      }
      return;
    }
    setLocalTab(
      tab,
      (local.get(tab) ?? []).filter((a) => a.id !== id),
    );
  };

  /** Adds every comment that is only in this browser to the Doc. */
  const shareLocal = async (aboutOf: (tab: string, annotation: Annotation) => CommentAbout) => {
    if (!service || !account) return;
    setBusy(true);
    try {
      for (const [tab, list] of local) {
        let left = list;
        for (const annotation of list) {
          const next = await service.create(docId, tab, annotation, aboutOf(tab, annotation));
          setShared((all) => [...all, next]);
          left = left.filter((a) => a.id !== annotation.id);
          setLocalTab(tab, left);
        }
      }
      setError(null);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const localCount = [...local.values()].reduce((n, l) => n + l.length, 0);

  /** The comments the panel shows for a Docs tab: one per paste, session or passage, the Doc's first. */
  const forTab = useCallback(
    (tab: string): Annotation[] => [...onePerTarget(shared.filter((c) => c.tab === tab)).map((c) => c.annotation), ...(local.get(tab) ?? [])],
    [shared, local],
  );
  const byId = useMemo(() => new Map(shared.map((c) => [c.annotation.id, c])), [shared]);

  return { service, account, shared, byId, localCount, error, busy, forTab, signIn, signOut, save, remove, shareLocal, refresh };
}

export type DocComments = ReturnType<typeof useDocComments>;

/**
 * What a comment is about, in words, from the edits it covers: for a comment that was written only in this browser,
 * whose paste or session the panel no longer has at hand.
 */
export function aboutFromEvents(events: readonly EditEvent[], a: Annotation): CommentAbout {
  const first = events.find((e) => e.seq === a.seqs[0]);
  const last = events.find((e) => e.seq === a.seqs[1]) ?? first;
  if (!first || !last) return { title: "Part of the edit history", detail: "" };
  if (a.seqs[0] === a.seqs[1] && first.ins) {
    const text = first.ins.replace(/\s+/g, " ").trim();
    const what = first.src === "paste-external" ? "Pasted from elsewhere" : first.src === "paste-internal" ? "Moved within the draft" : "Added all at once";
    return { title: `${what}, ${formatDateTime(first.t)}`, detail: `“${text.length > 60 ? `${text.slice(0, 59)}…` : text}”` };
  }
  return { title: `Edits from ${formatDateTime(first.t)} to ${formatDateTime(last.t)}`, detail: "" };
}

/** Who sees a comment, for the comment dialog's tip. */
export function commentsAbout(c: DocComments): TipContent {
  if (c.account) {
    return [
      "Breadcrumb adds this comment to the Doc's comments in Google Docs.",
      "Everyone who can see the Doc's comments sees it, in Breadcrumb and in Google Docs.",
    ];
  }
  return [
    "Breadcrumb saves this comment only in this browser.",
    c.service ? "To share it, connect your Google account under the Doc's title." : "No one else sees it.",
  ];
}

/** Under the Doc's title: where comments are saved, and a way to share them. */
export function CommentsLine({ comments, onShareLocal }: { comments: DocComments; onShareLocal: () => void }) {
  const { service, account, localCount, error, busy } = comments;
  if (!service || account === undefined) return null;
  const tip: TipContent = [
    "Breadcrumb can add comments to the Doc's comments in Google Docs. Then the writer and the reviewers see the same comments, on every computer, and in the report.",
    "To connect, choose the Google account that you use in this Doc. Google then asks you to allow Breadcrumb to see and add comments.",
    "Breadcrumb reads and changes only its own comments. It does not change the Doc's text.",
  ];
  return (
    <div className="sp-comments">
      {account ? (
        <p>
          {error ? `Google account: ${account.email}.` : `Comments are shared in the Doc as ${account.email}.`}{" "}
          <button type="button" className="link-button" onClick={() => void comments.signOut()} disabled={busy}>
            Disconnect
          </button>
        </p>
      ) : (
        <p>
          To see the comments in the Doc and share yours, connect your Google account. Until then, comments stay in this browser.{" "}
          <button type="button" className="link-button" onClick={() => void comments.signIn()} disabled={busy}>
            Connect Google account
          </button>{" "}
          <InfoTip label="About shared comments" tip={tip} />
        </p>
      )}
      {account && localCount > 0 && (
        <p>
          {plural(localCount, "comment")} {localCount === 1 ? "is" : "are"} only in this browser.{" "}
          <button type="button" className="link-button" onClick={onShareLocal} disabled={busy}>
            Add {localCount === 1 ? "it" : "them"} to the Doc
          </button>
        </p>
      )}
      {busy && (
        <p className="muted" role="status">
          Saving comments…
        </p>
      )}
      {error && (
        <p className="sp-comments-error" role="alert">
          {error}{" "}
          {account ? (
            <button type="button" className="link-button" onClick={() => void comments.refresh()}>
              Try again
            </button>
          ) : (
            <button type="button" className="link-button" onClick={() => void comments.signIn()} disabled={busy}>
              Connect again
            </button>
          )}
        </p>
      )}
    </div>
  );
}
