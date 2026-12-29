"use client";

/* eslint-disable @next/next/no-img-element -- local preview of the file being shared */

import { useEffect, useRef, useState } from "react";
import { LuImage, LuVideo, LuX } from "react-icons/lu";
import { createTextStatusAction } from "@/app/actions/statuses";
import { Alert, primary, secondary, textarea } from "@/components/community/ui";
import type { ApiStatus, ApiStatusBackground } from "@/lib/api";
import { FEED_LIMITS, prepareFile, uploadTo } from "@/lib/feed/upload";
import { MAX_STATUS_LENGTH, STATUS_COLOURS } from "@/lib/status/status";
import ColourPicker from "./ColourPicker";

const MB = 1024 * 1024;

interface Picked {
  file: File;
  kind: "IMAGE" | "VIDEO";
  preview: string;
}

/** Share text on a colour, or one photo or video with a caption. Nothing is sent until Share is pressed. */
export default function StatusComposer({ onShared }: { onShared: (status: ApiStatus) => void }) {
  const [body, setBody] = useState("");
  const [colour, setColour] = useState<ApiStatusBackground>("red");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const busy = progress !== null;

  const preview = picked?.preview;
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  function pick(file: File | undefined, kind: Picked["kind"]) {
    if (!file) return;
    const okType = kind === "IMAGE" ? /^image\/(jpeg|png|webp)$/.test(file.type) : /^video\/(mp4|webm|quicktime)$/.test(file.type);
    const limit = kind === "IMAGE" ? FEED_LIMITS.image : FEED_LIMITS.video;
    if (!okType) return setError(kind === "IMAGE" ? "Use a JPEG, PNG or WebP photo." : "Use an MP4 or WebM video.");
    if (file.size > limit) return setError(`${file.name} is too large. The limit is ${limit / MB} MB.`);
    setError(null);
    setPicked({ file, kind, preview: URL.createObjectURL(file) });
  }

  async function share() {
    setError(null);
    setProgress(0);
    try {
      let failure: string | undefined;
      let shared: ApiStatus | undefined;
      if (picked) {
        const res = await uploadTo<ApiStatus>("/api/status/upload", await prepareFile(picked.file), setProgress, { body: body.trim() });
        if (res.ok) shared = res.data;
        else failure = res.error;
      } else {
        const res = await createTextStatusAction(body, colour);
        if (res.success) shared = res.data;
        else failure = res.error;
      }
      if (!shared) return setError(failure ?? "Your status could not be shared.");
      setBody("");
      setPicked(null);
      onShared(shared);
    } catch {
      setError(picked ? "This file could not be read. Try another one." : "Your status could not be shared. Please try again.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <section aria-labelledby="status-new" className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-5">
      <h2 id="status-new" className="text-[16px] font-semibold text-[var(--rd-ink)]">
        Share a status
      </h2>
      <p className="mb-3 text-[13px] text-[var(--rd-mute)]">Your connections can see it for 24 hours.</p>

      <div className="space-y-3">
        {picked ? (
          <>
            <div className="relative overflow-hidden rounded-lg bg-[#101014]">
              {picked.kind === "VIDEO" ? <video src={picked.preview} controls playsInline className="mx-auto max-h-[420px] w-full object-contain" /> : <img src={picked.preview} alt="Your photo" className="mx-auto max-h-[420px] w-full object-contain" />}
              <button type="button" disabled={busy} onClick={() => setPicked(null)} aria-label="Remove the file" className="absolute right-2 top-2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:cursor-not-allowed">
                <LuX className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <textarea className={textarea} rows={2} maxLength={MAX_STATUS_LENGTH} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} aria-label="Caption" placeholder="Add a caption (optional)" />
          </>
        ) : (
          <>
            <textarea
              rows={4}
              maxLength={MAX_STATUS_LENGTH}
              value={body}
              disabled={busy}
              onChange={(e) => setBody(e.target.value)}
              aria-label="Status text"
              placeholder="How was your run today?"
              className="w-full resize-none rounded-lg px-4 py-6 text-center text-[20px] font-semibold leading-8 text-white outline-none placeholder:text-white/80 focus-visible:ring-2 focus-visible:ring-[var(--rd-ink)] focus-visible:ring-offset-2"
              style={{ background: STATUS_COLOURS[colour].css }}
            />
            <ColourPicker value={colour} onChange={setColour} disabled={busy} />
          </>
        )}

        {error ? <Alert tone="bad">{error}</Alert> : null}
        {busy && picked ? (
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--rd-line)]" role="progressbar" aria-label="Uploading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full bg-[var(--rd-accent)] transition-[width]" style={{ width: `${Math.max(progress * 100, 4)}%` }} />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${secondary} !px-3`} disabled={busy} onClick={() => photoInput.current?.click()}>
            <LuImage className="h-4 w-4" aria-hidden /> Photo
          </button>
          <button type="button" className={`${secondary} !px-3`} disabled={busy} onClick={() => videoInput.current?.click()}>
            <LuVideo className="h-4 w-4" aria-hidden /> Video
          </button>
          <span className="ml-auto text-[12px] text-[var(--rd-mute)]">
            {body.length}/{MAX_STATUS_LENGTH}
          </span>
          <button type="button" className={primary} disabled={busy || (!picked && !body.trim())} onClick={() => void share()}>
            {busy ? "Sharing" : error && picked ? "Try again" : "Share"}
          </button>
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => (pick(e.target.files?.[0], "IMAGE"), (e.target.value = ""))} />
          <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => (pick(e.target.files?.[0], "VIDEO"), (e.target.value = ""))} />
        </div>
      </div>
    </section>
  );
}
