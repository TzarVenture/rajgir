"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuBadgeCheck, LuFlag, LuMessageSquare, LuPencil, LuShieldCheck, LuTrash2 } from "react-icons/lu";
import { addReviewReplyAction, deleteReplyAction, deleteReviewAction, reportReplyAction, reportReviewAction, updateReplyAction } from "@/app/actions/tourism";
import { Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismReview, ApiTourismReviewReply } from "@/lib/api";

/** Who is looking. `null` = signed out (read only, with a sign-in link). */
export type ReviewViewer = { id: string; role: string | null } | null;

const MAX = 1000;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`).toUpperCase();
}

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function ReplyAvatar({ name, role }: { name: string; role: string }) {
  const tone = role === "OWNER" ? "border-emerald-200 bg-emerald-100 text-emerald-800" : role === "ADMIN" ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-charcoal-100 text-charcoal-700";
  return (
    <span aria-hidden className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${tone}`}>
      {initials(name)}
    </span>
  );
}

export function RoleBadge({ role }: { role: string }) {
  if (role === "OWNER")
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
        <LuBadgeCheck className="h-3 w-3" aria-hidden /> Host
      </span>
    );
  if (role === "ADMIN")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-brand-red px-2 py-0.5 text-[11px] font-semibold text-white">
        <LuShieldCheck className="h-3 w-3" aria-hidden /> Organisers
      </span>
    );
  return null;
}

type Target = { kind: "review" | "reply"; id: string; text: string };

const linkBtn = "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold text-charcoal-600 hover:bg-charcoal-100 hover:text-charcoal-900 disabled:opacity-50";

/**
 * The conversation under one review, the same on every page (offer page, hotel page, My trips, the host's Reviews
 * page, staff review list). Anyone signed in can reply; authors edit or delete their own words; staff delete
 * anything; everyone else can report to the organisers. The server decides the Host / Organisers badge.
 */
export function ReviewConversation({
  review,
  viewer,
  ownerUserId = null,
  reviewActions = true,
  closed = false,
  signInHref,
}: {
  review: Pick<ApiTourismReview, "id" | "userId" | "authorName" | "rating" | "comment" | "replies">;
  viewer: ReviewViewer;
  /** The listing partner's account, to say "Replying as Host". */
  ownerUserId?: string | null;
  /** Show Reply / Report / Delete for the review itself (off where the page has its own controls). */
  reviewActions?: boolean;
  /** No new replies (for example a review hidden by staff). */
  closed?: boolean;
  /** Where "Sign in to reply" goes when signed out; omit to show nothing. */
  signInHref?: string;
}) {
  const router = useRouter();
  const isAdmin = viewer?.role === "SUPER_ADMIN";
  const isHost = Boolean(viewer && ownerUserId && viewer.id === ownerUserId);
  const isReviewAuthor = Boolean(viewer && review.userId && viewer.id === review.userId);
  const replies = review.replies ?? [];

  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState<Target | null>(null);
  const [rep, setRep] = useState<Target | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const done = (ok: boolean, text: string) => {
    setMsg({ tone: ok ? "success" : "error", text });
    if (ok) router.refresh();
  };

  async function post() {
    const body = text.trim();
    if (!body) return;
    setBusy("post");
    const res = await addReviewReplyAction(review.id, body);
    setBusy(null);
    if (!res.success) return done(false, res.error ?? "We could not post your reply.");
    setText("");
    setComposing(false);
    done(true, "Reply posted.");
  }

  async function saveEdit(r: ApiTourismReviewReply) {
    const body = editText.trim();
    if (!body) return;
    setBusy(r.id);
    const res = await updateReplyAction(r.id, body);
    setBusy(null);
    if (!res.success) return done(false, res.error ?? "We could not save the change.");
    setEditing(null);
    done(true, "Reply updated.");
  }

  async function confirmDelete() {
    if (!del) return;
    setBusy(del.id);
    const res = del.kind === "review" ? await deleteReviewAction(del.id) : await deleteReplyAction(del.id);
    setBusy(null);
    if (!res.success) return done(false, res.error ?? "We could not delete it.");
    setDel(null);
    done(true, del.kind === "review" ? "Review deleted." : "Reply deleted.");
  }

  async function sendReport() {
    if (!rep) return;
    if (reason.trim().length < 3) return setMsg({ tone: "error", text: "Say briefly what is wrong (at least 3 characters)." });
    setBusy(rep.id);
    const res = rep.kind === "review" ? await reportReviewAction(rep.id, reason) : await reportReplyAction(rep.id, reason);
    setBusy(null);
    if (!res.success) return setMsg({ tone: "error", text: res.error ?? "We could not send the report." });
    setRep(null);
    setReason("");
    setMsg({ tone: "success", text: res.data?.alreadyReported ? "You already reported this. The organisers will look at it." : "Thanks. The organisers will look at it." });
  }

  const reviewSnippet = review.comment ?? `${review.rating}★ review by ${review.authorName}`;

  return (
    <div className="mt-3 space-y-3">
      {reviewActions && (viewer || signInHref) ? (
        <div className="flex flex-wrap items-center gap-1">
          {viewer && !closed ? (
            <button type="button" className={linkBtn} onClick={() => setComposing((v) => !v)} aria-expanded={composing}>
              <LuMessageSquare className="h-3.5 w-3.5" aria-hidden /> Reply{replies.length ? ` (${replies.length})` : ""}
            </button>
          ) : null}
          {!viewer && signInHref && !closed ? (
            <Link href={signInHref} className={linkBtn}>
              <LuMessageSquare className="h-3.5 w-3.5" aria-hidden /> Sign in to reply
            </Link>
          ) : null}
          {viewer && !isReviewAuthor && !isAdmin ? (
            <button type="button" className={linkBtn} onClick={() => (setRep({ kind: "review", id: review.id, text: reviewSnippet }), setReason(""))}>
              <LuFlag className="h-3.5 w-3.5" aria-hidden /> Report
            </button>
          ) : null}
          {isReviewAuthor || isAdmin ? (
            <button type="button" className={`${linkBtn} text-red-700 hover:text-red-800`} onClick={() => setDel({ kind: "review", id: review.id, text: reviewSnippet })}>
              <LuTrash2 className="h-3.5 w-3.5" aria-hidden /> Delete review
            </button>
          ) : null}
        </div>
      ) : null}

      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      {replies.length ? (
        <ul className="space-y-2 border-l-2 border-charcoal-200 pl-3 sm:ml-2 sm:pl-4">
          {replies.map((r) => {
            const mine = Boolean(viewer && r.userId && viewer.id === r.userId);
            const tone = r.authorRole === "OWNER" ? "border-emerald-200/70 bg-emerald-50/40" : r.authorRole === "ADMIN" ? "border-brand-red/25 bg-brand-red-light/40" : "border-charcoal-200/80 bg-surface-soft";
            return (
              <li key={r.id} id={`reply-${r.id}`} className={`rounded-lg border px-3 py-2.5 text-sm ${tone}`}>
                <div className="flex items-start gap-2.5">
                  <ReplyAvatar name={r.authorName} role={r.authorRole} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-charcoal-900">{r.authorName}</span>
                      <RoleBadge role={r.authorRole} />
                      <span className="text-xs text-charcoal-500">
                        {when(r.createdAt)}
                        {r.editedAt ? " · edited" : ""}
                      </span>
                    </p>
                    {editing === r.id ? (
                      <div className="mt-2 space-y-2">
                        <Textarea aria-label="Edit your reply" rows={2} maxLength={MAX} value={editText} onChange={(e) => setEditText(e.target.value)} />
                        <div className="flex items-center gap-2">
                          <Button size="sm" loading={busy === r.id} disabled={!editText.trim()} onClick={() => void saveEdit(r)}>
                            Save
                          </Button>
                          <Button size="sm" variant="tertiary" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 whitespace-pre-line break-words text-charcoal-700">{r.body}</p>
                    )}
                    {viewer && editing !== r.id ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {mine && !closed ? (
                          <button type="button" className={linkBtn} onClick={() => (setEditing(r.id), setEditText(r.body))}>
                            <LuPencil className="h-3 w-3" aria-hidden /> Edit
                          </button>
                        ) : null}
                        {!closed ? (
                          <button type="button" className={linkBtn} onClick={() => (setComposing(true), setText(`@${r.authorName} `))}>
                            <LuMessageSquare className="h-3 w-3" aria-hidden /> Reply
                          </button>
                        ) : null}
                        {!mine && !isAdmin ? (
                          <button type="button" className={linkBtn} onClick={() => (setRep({ kind: "reply", id: r.id, text: r.body }), setReason(""))}>
                            <LuFlag className="h-3 w-3" aria-hidden /> Report
                          </button>
                        ) : null}
                        {mine || isAdmin ? (
                          <button type="button" className={`${linkBtn} text-red-700`} onClick={() => setDel({ kind: "reply", id: r.id, text: r.body })}>
                            <LuTrash2 className="h-3 w-3" aria-hidden /> Delete
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {viewer && composing && !closed ? (
        <div className="space-y-2 border-l-2 border-brand-red/40 pl-3 sm:ml-2 sm:pl-4">
          <label htmlFor={`compose-${review.id}`} className="text-xs font-semibold text-charcoal-600">
            {isAdmin ? "Reply as the organisers (shown with an Organisers badge)" : isHost ? "Reply as the host (shown with a Host badge)" : "Your reply (shown with your first name)"}
          </label>
          <Textarea id={`compose-${review.id}`} rows={2} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply…" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" loading={busy === "post"} disabled={!text.trim()} onClick={() => void post()}>
              Post reply
            </Button>
            <Button size="sm" variant="tertiary" onClick={() => setComposing(false)}>
              Cancel
            </Button>
            <span className="ml-auto text-xs text-charcoal-500">
              {text.length}/{MAX}
            </span>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(del)}
        onClose={() => (busy ? undefined : setDel(null))}
        title={del?.kind === "review" ? "Delete this review?" : "Delete this reply?"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDel(null)} disabled={Boolean(busy)}>
              Keep it
            </Button>
            <Button loading={Boolean(del) && busy === del?.id} onClick={() => void confirmDelete()}>
              Delete
            </Button>
          </>
        }
      >
        <blockquote className="rounded-lg border-l-4 border-brand-red/40 bg-surface-soft px-3 py-2 text-sm text-charcoal-700">{del?.text}</blockquote>
        <p className="mt-3 text-sm text-charcoal-600">
          {del?.kind === "review" ? "The review and every reply under it are removed for good." : "The reply is removed for good."}
          {isAdmin && !isReviewAuthor ? " This is recorded in the audit log." : ""}
        </p>
      </Modal>

      <Modal
        open={Boolean(rep)}
        onClose={() => (busy ? undefined : setRep(null))}
        title={rep?.kind === "review" ? "Report this review" : "Report this reply"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRep(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button loading={Boolean(rep) && busy === rep?.id} onClick={() => void sendReport()}>
              Send report
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <blockquote className="rounded-lg border-l-4 border-charcoal-200 bg-surface-soft px-3 py-2 text-charcoal-700">{rep?.text}</blockquote>
          <p className="text-xs text-charcoal-500">The organisers check every report. Nothing is removed automatically, and the writer is not told who reported it.</p>
          <Field label="What is wrong?" htmlFor={`report-${review.id}`} required>
            <Textarea id={`report-${review.id}`} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Abusive, spam, personal phone number, false claim…" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
