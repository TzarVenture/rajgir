"use client";

/* eslint-disable @next/next/no-img-element -- local previews of files being uploaded */

import { useCallback, useEffect, useRef, useState } from "react";
import { LuImage, LuLink, LuRotateCw, LuVideo, LuX } from "react-icons/lu";
import { createPostAction, discardFeedMediaAction, updatePostAction } from "@/app/actions/feed";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { Alert, Modal, field, primary, secondary, textarea } from "@/components/community/ui";
import type { ApiFeedPost } from "@/lib/api";
import { FEED_LIMITS, prepareFile, uploadFeedFile } from "@/lib/feed/upload";

const MAX = 3000;
const MB = 1024 * 1024;

interface Attachment {
  key: string;
  file: File;
  kind: "IMAGE" | "VIDEO";
  preview: string;
  progress: number;
  mediaId?: string;
  error?: string;
}

interface Props {
  /** Editing this post (text only); otherwise writing a new one. */
  post?: ApiFeedPost;
  onClose: () => void;
  onSaved: (post: ApiFeedPost) => void;
}

/** Write or edit a post. Photos and videos upload as soon as they are picked; publishing attaches them. */
export default function PostComposer({ post, onClose, onSaved }: Props) {
  const [body, setBody] = useState(post?.body ?? "");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  /** Attachments still wanted. An upload that finishes after its file was removed is thrown away. */
  const wanted = useRef(new Set<string>());
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const patch = useCallback((key: string, change: Partial<Attachment>) => setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...change } : f))), []);

  async function upload(key: string, file: File) {
    patch(key, { error: undefined, progress: 0 });
    let result: Awaited<ReturnType<typeof uploadFeedFile>>;
    try {
      result = await uploadFeedFile(await prepareFile(file), (progress) => patch(key, { progress }));
    } catch {
      result = { ok: false, error: "This file could not be read." };
    }
    if (!wanted.current.has(key)) {
      if (result.ok) void discardFeedMediaAction(result.data.id);
      return;
    }
    patch(key, result.ok ? { mediaId: result.data.id, progress: 1 } : { error: result.error });
  }

  function pick(list: FileList | null, kind: "IMAGE" | "VIDEO") {
    if (!list?.length) return;
    setError(null);
    let picked = Array.from(list);
    if (kind === "IMAGE") {
      const room = FEED_LIMITS.images - files.length;
      if (picked.length > room) setError(`A post can carry at most ${FEED_LIMITS.images} photos.`);
      picked = picked.slice(0, Math.max(room, 0));
    } else picked = picked.slice(0, 1);

    const added: Attachment[] = [];
    for (const file of picked) {
      const okType = kind === "IMAGE" ? /^image\/(jpeg|png|webp)$/.test(file.type) : /^video\/(mp4|webm|quicktime)$/.test(file.type);
      const limit = kind === "IMAGE" ? FEED_LIMITS.image : FEED_LIMITS.video;
      if (!okType) setError(kind === "IMAGE" ? "Use a JPEG, PNG or WebP photo." : "Use an MP4 or WebM video.");
      else if (file.size > limit) setError(`${file.name} is too large. The limit is ${limit / MB} MB.`);
      else {
        const key = crypto.randomUUID();
        const preview = URL.createObjectURL(file);
        previews.current.add(preview);
        wanted.current.add(key);
        added.push({ key, file, kind, preview, progress: 0 });
      }
    }
    setFiles((current) => [...current, ...added]);
    added.forEach((a) => void upload(a.key, a.file));
  }

  function removeFile(item: Attachment) {
    wanted.current.delete(item.key);
    setFiles((list) => list.filter((f) => f.key !== item.key));
    if (item.mediaId) void discardFeedMediaAction(item.mediaId);
  }

  function discard() {
    wanted.current.clear();
    files.forEach((f) => f.mediaId && void discardFeedMediaAction(f.mediaId));
    onClose();
  }

  const dirty = post ? body !== post.body : !!(body.trim() || files.length || link.trim());
  // Modal re-focuses itself whenever its onClose changes, so the handler it gets must never change.
  const latest = useRef({ dirty, confirmDiscard, busy, onClose });
  useEffect(() => {
    latest.current = { dirty, confirmDiscard, busy, onClose };
  });
  const requestClose = useCallback(() => {
    const now = latest.current;
    if (now.busy || now.confirmDiscard) return;
    if (now.dirty) setConfirmDiscard(true);
    else now.onClose();
  }, []);
  const keepWriting = useCallback(() => setConfirmDiscard(false), []);

  const uploading = files.some((f) => !f.mediaId && !f.error);
  const failed = files.some((f) => f.error);
  const attachments = post ? post.media.length > 0 || !!post.video : files.length > 0 || !!link.trim();
  const canSubmit = !busy && !uploading && !failed && (!!body.trim() || attachments) && (!post || dirty);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = post
      ? await updatePostAction(post.id, body)
      : await createPostAction({
          body: body.trim() || undefined,
          mediaIds: files.length ? files.map((f) => f.mediaId!) : undefined,
          videoUrl: link.trim() || undefined,
        });
    setBusy(false);
    if (!res.success || !res.data) return setError(res.error ?? "Your post could not be saved.");
    onSaved(res.data);
  }

  const hasVideo = files.some((f) => f.kind === "VIDEO");
  const tool = `${secondary} !px-3`;

  return (
    <>
      <Modal
        wide
        title={post ? "Edit post" : "Create a post"}
        subtitle={post ? "Only the text can be changed." : "Every signed-in member can see it."}
        onClose={requestClose}
        footer={
          <>
            <button type="button" className={secondary} onClick={requestClose} disabled={busy}>
              Cancel
            </button>
            <button type="button" className={primary} disabled={!canSubmit} onClick={() => void submit()}>
              {busy ? "Saving" : uploading ? "Uploading" : post ? "Save" : "Publish"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <textarea className={textarea} rows={6} maxLength={MAX} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Post text" placeholder="What do you want to share with runners?" />
          <p className="text-right text-[12px] text-[var(--rd-mute)]">
            {body.length}/{MAX}
          </p>

          {files.length ? (
            <ul className={`grid gap-2 ${hasVideo ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-4"}`}>
              {files.map((f) => (
                <li key={f.key} className={`relative overflow-hidden rounded-lg border border-[var(--rd-line)] bg-[var(--rd-soft)] ${hasVideo ? "aspect-video" : "aspect-square"}`}>
                  {f.kind === "VIDEO" ? <video src={f.preview} muted playsInline className="h-full w-full object-contain" /> : <img src={f.preview} alt={f.file.name} className="h-full w-full object-cover" />}
                  <button type="button" onClick={() => removeFile(f)} aria-label={`Remove ${f.file.name}`} className="absolute right-1 top-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">
                    <LuX className="h-4 w-4" aria-hidden />
                  </button>
                  {f.error ? (
                    <div className="absolute inset-x-0 bottom-0 bg-[#FDECEC] p-1.5 text-center text-[11px] leading-4 text-[#B4141A]">
                      {f.error}
                      <button type="button" onClick={() => void upload(f.key, f.file)} className="mx-auto flex cursor-pointer items-center gap-1 font-semibold underline">
                        <LuRotateCw className="h-3 w-3" aria-hidden /> Retry
                      </button>
                    </div>
                  ) : !f.mediaId ? (
                    <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/30" role="progressbar" aria-label="Uploading" aria-valuenow={Math.round(f.progress * 100)}>
                      <div className="h-full bg-[var(--rd-accent)]" style={{ width: `${Math.max(f.progress * 100, 4)}%` }} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {linkOpen ? (
            <input className={field} type="url" value={link} maxLength={500} onChange={(e) => setLink(e.target.value)} aria-label="Video link" placeholder="Paste a YouTube, Vimeo or Cloudflare Stream link" autoFocus />
          ) : null}

          {error ? <Alert tone="bad">{error}</Alert> : null}

          {post ? null : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={tool} disabled={hasVideo || linkOpen || files.length >= FEED_LIMITS.images} onClick={() => photoInput.current?.click()}>
                <LuImage className="h-4 w-4" aria-hidden /> Photos
              </button>
              <button type="button" className={tool} disabled={files.length > 0 || linkOpen} onClick={() => videoInput.current?.click()}>
                <LuVideo className="h-4 w-4" aria-hidden /> Video
              </button>
              <button
                type="button"
                className={tool}
                disabled={files.length > 0}
                aria-pressed={linkOpen}
                onClick={() => {
                  setLinkOpen((open) => !open);
                  setLink("");
                }}
              >
                <LuLink className="h-4 w-4" aria-hidden /> {linkOpen ? "Remove link" : "Video link"}
              </button>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => (pick(e.target.files, "IMAGE"), (e.target.value = ""))} />
              <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => (pick(e.target.files, "VIDEO"), (e.target.value = ""))} />
            </div>
          )}
        </div>
      </Modal>
      {confirmDiscard ? (
        <ConfirmDialog title="Discard this post?" message="What you wrote and attached will be lost." confirmLabel="Discard" danger onConfirm={discard} onCancel={keepWriting} />
      ) : null}
    </>
  );
}
