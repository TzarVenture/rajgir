"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuBookmark, LuEllipsis, LuLink, LuMessageCircle, LuPencil, LuFlag, LuShare2, LuThumbsUp, LuTrash2 } from "react-icons/lu";
import { deletePostAction, likePostAction, savePostAction, sharePostAction } from "@/app/actions/feed";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiFeedPost } from "@/lib/api";
import { plural, timeAgo } from "@/lib/feed/format";
import PostComments from "./PostComments";
import PostComposer from "./PostComposer";
import PostMedia from "./PostMedia";
import PostText from "./PostText";
import ReportPostDialog from "./ReportPostDialog";

export interface FeedMe {
  name: string;
  avatarUrl?: string | null;
}

interface Props {
  post: ApiFeedPost;
  me: FeedMe;
  /** The post's own page: full text, comments open. */
  single?: boolean;
  onChange: (post: ApiFeedPost) => void;
  /** Deleted, or reported (hidden from the reporter). */
  onRemoved: (id: string, notice: string) => void;
}

const action =
  "flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--rd-soft)] disabled:cursor-default";

export default function PostCard({ post, me, single, onChange, onRemoved }: Props) {
  const [commentsOpen, setCommentsOpen] = useState(!!single);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef({ like: false, save: false });
  const menuRef = useRef<HTMLDivElement>(null);
  // Answers arrive after other changes may have been made: always apply them to the newest copy of the post.
  const latest = useRef(post);
  useEffect(() => {
    latest.current = post;
  }, [post]);
  const change = useCallback(
    (patch: Partial<ApiFeedPost>) => {
      latest.current = { ...latest.current, ...patch };
      onChange(latest.current);
    },
    [onChange],
  );

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  // Like and save show at once and go back if the server says no; further taps wait for the answer.
  async function toggleLike() {
    if (busy.current.like) return;
    busy.current.like = true;
    const before = { liked: post.liked, likeCount: post.likeCount };
    change({ liked: !before.liked, likeCount: before.likeCount + (before.liked ? -1 : 1) });
    const res = await likePostAction(post.id, !before.liked);
    busy.current.like = false;
    if (res.success && res.data) change(res.data);
    else {
      change(before);
      setMessage(res.error ?? "Could not update your like.");
    }
  }

  async function toggleSave() {
    if (busy.current.save) return;
    busy.current.save = true;
    const saved = post.saved;
    change({ saved: !saved });
    const res = await savePostAction(post.id, !saved);
    busy.current.save = false;
    if (!res.success) change({ saved });
    setMessage(res.success ? (saved ? "Removed from saved posts." : "Saved.") : (res.error ?? "Could not save the post."));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/feed/${post.id}`);
      setMessage("Link copied.");
      return true;
    } catch {
      setMessage("Could not copy the link.");
      return false;
    }
  }

  async function share() {
    const url = `${window.location.origin}/feed/${post.id}`;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: `${post.author.name} on Rajgir Marathon`, url });
      } else if (!(await copyLink())) return;
    } catch {
      return; // the person closed the share sheet
    }
    const res = await sharePostAction(post.id);
    if (res.success && res.data) change({ shareCount: res.data.shareCount });
  }

  async function remove() {
    setConfirmDelete(false);
    const res = await deletePostAction(post.id);
    if (!res.success) return setMessage(res.error ?? "Could not delete the post.");
    onRemoved(post.id, "Post deleted.");
  }

  const onCount = useCallback((next: (n: number) => number) => change({ commentCount: next(latest.current.commentCount) }), [change]);
  const closeReport = useCallback(() => setReporting(false), []);
  const cancelDelete = useCallback(() => setConfirmDelete(false), []);
  const closeEditor = useCallback(() => setEditing(false), []);

  const item = "flex min-h-10 w-full cursor-pointer items-center gap-2.5 px-3 text-left text-[14px] text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]";
  const headline = post.author.stageName ?? (post.author.role === "INFLUENCER" ? "Influencer" : null);

  return (
    <article className="rounded-xl border border-[var(--rd-line)] bg-white">
      <header className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-5">
        <Avatar name={post.author.name} src={post.author.avatarUrl} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-5 text-[var(--rd-ink)]">{post.author.name}</p>
          {headline ? <p className="truncate text-[13px] leading-5 text-[var(--rd-text)]">{headline}</p> : null}
          <p className="text-[12px] leading-5 text-[var(--rd-mute)]">
            <Link href={`/feed/${post.id}`} className="hover:underline">
              <time dateTime={post.createdAt} suppressHydrationWarning>
                {timeAgo(post.createdAt)}
              </time>
            </Link>
            {post.editedAt ? " · Edited" : ""}
          </p>
        </div>
        <div ref={menuRef} className="relative">
          <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-label="Post options" className="-mr-2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[var(--rd-mute)] hover:bg-[var(--rd-soft)]">
            <LuEllipsis className="h-5 w-5" aria-hidden />
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-11 z-20 w-44 overflow-hidden rounded-lg border border-[var(--rd-line)] bg-white py-1 shadow-lg" onClick={() => setMenuOpen(false)}>
              <button type="button" className={item} onClick={() => void copyLink()}>
                <LuLink className="h-4 w-4" aria-hidden /> Copy link
              </button>
              {post.canEdit ? (
                <button type="button" className={item} onClick={() => setEditing(true)}>
                  <LuPencil className="h-4 w-4" aria-hidden /> Edit
                </button>
              ) : (
                <button type="button" className={item} onClick={() => setReporting(true)}>
                  <LuFlag className="h-4 w-4" aria-hidden /> Report
                </button>
              )}
              {post.canDelete ? (
                <button type="button" className={`${item} !text-[#B4141A]`} onClick={() => setConfirmDelete(true)}>
                  <LuTrash2 className="h-4 w-4" aria-hidden /> Delete
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {post.body ? <PostText text={post.body} full={single} /> : null}
      <PostMedia post={post} />

      {post.likeCount || post.commentCount || post.shareCount ? (
        <div className="flex items-center justify-between gap-3 px-4 pt-2.5 text-[12px] text-[var(--rd-mute)] sm:px-5">
          <span>{post.likeCount ? plural(post.likeCount, "like") : ""}</span>
          <span className="flex gap-3">
            {post.commentCount ? (
              <button type="button" className="cursor-pointer hover:underline" onClick={() => setCommentsOpen(true)}>
                {plural(post.commentCount, "comment")}
              </button>
            ) : null}
            {post.shareCount ? <span>{plural(post.shareCount, "share")}</span> : null}
          </span>
        </div>
      ) : null}

      <div className="mt-2 flex gap-1 border-t border-[var(--rd-line)] px-2 py-1">
        <button type="button" aria-pressed={post.liked} onClick={() => void toggleLike()} className={`${action} ${post.liked ? "text-[var(--rd-accent)]" : "text-[var(--rd-text)]"}`}>
          <LuThumbsUp className={`h-[18px] w-[18px] ${post.liked ? "fill-current" : ""}`} aria-hidden /> Like
        </button>
        <button type="button" aria-expanded={commentsOpen} onClick={() => setCommentsOpen((o) => !o)} className={`${action} text-[var(--rd-text)]`}>
          <LuMessageCircle className="h-[18px] w-[18px]" aria-hidden /> Comment
        </button>
        <button type="button" onClick={() => void share()} className={`${action} text-[var(--rd-text)]`}>
          <LuShare2 className="h-[18px] w-[18px]" aria-hidden /> Share
        </button>
        <button type="button" aria-pressed={post.saved} onClick={() => void toggleSave()} className={`${action} ${post.saved ? "text-[var(--rd-accent)]" : "text-[var(--rd-text)]"}`}>
          <LuBookmark className={`h-[18px] w-[18px] ${post.saved ? "fill-current" : ""}`} aria-hidden /> {post.saved ? "Saved" : "Save"}
        </button>
      </div>

      {message ? (
        <p role="status" className="px-4 pb-2 text-center text-[12px] text-[var(--rd-mute)]">
          {message}
        </p>
      ) : null}
      {commentsOpen ? <PostComments postId={post.id} me={me} onCount={onCount} /> : null}

      {editing ? (
        <PostComposer
          post={post}
          onClose={closeEditor}
          onSaved={(saved) => {
            latest.current = saved;
            onChange(saved);
            setEditing(false);
          }}
        />
      ) : null}
      {reporting ? (
        <ReportPostDialog
          postId={post.id}
          onClose={closeReport}
          onReported={() => {
            setReporting(false);
            onRemoved(post.id, "Thanks. Your report was sent and the post is now hidden from you.");
          }}
        />
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog title="Delete post?" message="Its likes, comments and files are deleted too." confirmLabel="Delete" danger onConfirm={() => void remove()} onCancel={cancelDelete} />
      ) : null}
    </article>
  );
}
