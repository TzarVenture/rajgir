"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LuLoaderCircle } from "react-icons/lu";
import { addCommentAction, deleteCommentAction, loadCommentsAction } from "@/app/actions/feed";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiFeedComment } from "@/lib/api";
import { plural, timeAgo } from "@/lib/feed/format";
import { LinkedText } from "./PostText";

const MAX = 1250;

interface Me {
  name: string;
  avatarUrl?: string | null;
}

function CommentForm({ me, placeholder, autoFocus, onSend }: { me: Me; placeholder: string; autoFocus?: boolean; onSend: (body: string) => Promise<string | null> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    const problem = await onSend(body.trim());
    setBusy(false);
    if (problem) setError(problem);
    else setBody("");
  }

  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Avatar name={me.name} src={me.avatarUrl} size="xs" />
      <div className="min-w-0 flex-1">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && void submit()}
          autoFocus={autoFocus}
          rows={1}
          maxLength={MAX}
          aria-label={placeholder}
          placeholder={placeholder}
          className="max-h-40 min-h-10 w-full resize-y rounded-2xl border border-[var(--rd-line)] bg-white px-3.5 py-2 text-[14px] leading-5 text-[var(--rd-ink)] outline-none [field-sizing:content] placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)]"
        />
        {error ? (
          <p role="alert" className="mt-1 text-[12px] text-[#B4141A]">
            {error}
          </p>
        ) : null}
      </div>
      <button type="submit" disabled={busy || !body.trim()} className="h-10 shrink-0 cursor-pointer rounded-lg bg-[var(--rd-accent)] px-3 text-[13px] font-medium text-white hover:bg-[var(--rd-accent-dark)] disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Posting" : "Post"}
      </button>
    </form>
  );
}

function CommentBody({ comment, onReply, onDelete }: { comment: ApiFeedComment; onReply: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <Avatar name={comment.author.name} src={comment.author.avatarUrl} size="xs" />
      <div className="min-w-0 flex-1">
        <div className="rounded-xl bg-[var(--rd-soft)] px-3 py-2">
          <p className="text-[13px] font-semibold leading-5 text-[var(--rd-ink)]">{comment.author.name}</p>
          <p className="whitespace-pre-wrap break-words text-[14px] leading-5 text-[var(--rd-ink)]">
            <LinkedText text={comment.body} />
          </p>
        </div>
        <div className="mt-0.5 flex items-center gap-3 pl-3 text-[12px] text-[var(--rd-mute)]">
          <time dateTime={comment.createdAt} suppressHydrationWarning>
            {timeAgo(comment.createdAt)}
          </time>
          <button type="button" onClick={onReply} className="cursor-pointer py-1 font-medium hover:text-[var(--rd-ink)]">
            Reply
          </button>
          {comment.canDelete ? (
            <button type="button" onClick={onDelete} className="cursor-pointer py-1 font-medium hover:text-[#B4141A]">
              Delete
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface Thread {
  replies: ApiFeedComment[];
  cursor: string | null;
  open: boolean;
  loading: boolean;
}

const merge = (a: ApiFeedComment[], b: ApiFeedComment[]) => [...a, ...b.filter((c) => !a.some((x) => x.id === c.id))];

/** The conversation under a post: newest comments first, replies (one level) read downwards. */
export default function PostComments({ postId, me, onCount }: { postId: string; me: Me; onCount: (next: (n: number) => number) => void }) {
  const [comments, setComments] = useState<ApiFeedComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ApiFeedComment | null>(null);
  const started = useRef(false);

  const load = useCallback(
    async (after?: string) => {
      setLoading(true);
      setError(null);
      const res = await loadCommentsAction(postId, null, after);
      setLoading(false);
      if (!res.success || !res.data) return setError(res.error ?? "Comments could not be loaded.");
      const page = res.data;
      setComments((list) => merge(list, page.comments));
      setCursor(page.nextCursor);
    },
    [postId],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function openThread(id: string) {
    const current = threads[id];
    const after = current?.open ? (current.cursor ?? undefined) : undefined;
    setThreads((t) => ({ ...t, [id]: { replies: current?.replies ?? [], cursor: current?.cursor ?? null, open: true, loading: true } }));
    const res = await loadCommentsAction(postId, id, after);
    if (!res.success) setError(res.error ?? "Replies could not be loaded.");
    setThreads((t) => ({
      ...t,
      [id]: { replies: merge(t[id]?.replies ?? [], res.data?.comments ?? []), cursor: res.data?.nextCursor ?? null, open: res.success, loading: false },
    }));
  }

  async function send(body: string, parentId?: string): Promise<string | null> {
    const res = await addCommentAction(postId, body, parentId);
    if (!res.success || !res.data) return res.error ?? "Your comment could not be posted.";
    const created = res.data;
    onCount((n) => n + 1);
    if (!created.parentId) setComments((list) => [created, ...list]);
    else {
      const id = created.parentId;
      setComments((list) => list.map((c) => (c.id === id ? { ...c, replyCount: c.replyCount + 1 } : c)));
      setThreads((t) => ({ ...t, [id]: { cursor: t[id]?.cursor ?? null, loading: false, open: true, replies: merge(t[id]?.replies ?? [], [created]) } }));
      setReplyTo(null);
    }
    return null;
  }

  async function remove(comment: ApiFeedComment) {
    setToDelete(null);
    const res = await deleteCommentAction(comment.id);
    if (!res.success || !res.data) return setError(res.error ?? "The comment could not be deleted.");
    const total = res.data.commentCount;
    onCount(() => total);
    if (!comment.parentId) return setComments((list) => list.filter((c) => c.id !== comment.id));
    const id = comment.parentId;
    setComments((list) => list.map((c) => (c.id === id ? { ...c, replyCount: Math.max(0, c.replyCount - 1) } : c)));
    setThreads((t) => (t[id] ? { ...t, [id]: { ...t[id], replies: t[id].replies.filter((r) => r.id !== comment.id) } } : t));
  }

  const cancelDelete = useCallback(() => setToDelete(null), []);
  const more = "cursor-pointer py-1 text-[13px] font-medium text-[var(--rd-mute)] hover:text-[var(--rd-ink)]";

  return (
    <div className="space-y-3 border-t border-[var(--rd-line)] px-4 py-3 sm:px-5">
      <CommentForm me={me} placeholder="Add a comment" onSend={(body) => send(body)} />
      {error ? (
        <p role="alert" className="text-[13px] text-[#B4141A]">
          {error}{" "}
          <button type="button" className="cursor-pointer font-medium underline" onClick={() => void load(cursor ?? undefined)}>
            Retry
          </button>
        </p>
      ) : null}
      {!loading && !error && comments.length === 0 ? <p className="text-[13px] text-[var(--rd-mute)]">No comments yet. Start the conversation.</p> : null}
      <ul className="space-y-3">
        {comments.map((c) => {
          const thread = threads[c.id];
          const shown = thread?.replies ?? [];
          return (
            <li key={c.id} className="space-y-2">
              <CommentBody comment={c} onReply={() => setReplyTo(c.id)} onDelete={() => setToDelete(c)} />
              <div className="space-y-2 pl-10">
                {shown.length ? (
                  <ul className="space-y-2">
                    {shown.map((r) => (
                      <li key={r.id}>
                        <CommentBody comment={r} onReply={() => setReplyTo(c.id)} onDelete={() => setToDelete(r)} />
                      </li>
                    ))}
                  </ul>
                ) : null}
                {thread?.loading ? (
                  <LuLoaderCircle className="h-4 w-4 animate-spin text-[var(--rd-mute)]" aria-label="Loading replies" />
                ) : c.replyCount > 0 && !thread?.open ? (
                  <button type="button" className={more} onClick={() => void openThread(c.id)}>
                    Show {plural(c.replyCount, "reply").replace("replys", "replies")}
                  </button>
                ) : thread?.cursor ? (
                  <button type="button" className={more} onClick={() => void openThread(c.id)}>
                    More replies
                  </button>
                ) : null}
                {replyTo === c.id ? <CommentForm me={me} autoFocus placeholder={`Reply to ${c.author.name}`} onSend={(body) => send(body, c.id)} /> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {loading ? <LuLoaderCircle className="mx-auto h-5 w-5 animate-spin text-[var(--rd-mute)]" aria-label="Loading comments" /> : null}
      {cursor && !loading ? (
        <button type="button" className={more} onClick={() => void load(cursor)}>
          More comments
        </button>
      ) : null}
      {toDelete ? (
        <ConfirmDialog
          title="Delete comment?"
          message={toDelete.replyCount > 0 ? "Its replies are deleted too." : "This cannot be undone."}
          confirmLabel="Delete"
          danger
          onConfirm={() => void remove(toDelete)}
          onCancel={cancelDelete}
        />
      ) : null}
    </div>
  );
}
