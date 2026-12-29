"use client";

/* eslint-disable @next/next/no-img-element -- photos come from the public file storage, already sized for the web */

import { useCallback, useEffect, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import type { ApiFeedPost } from "@/lib/api";

function Lightbox({ urls, start, onClose }: { urls: string[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  const step = useCallback((by: number) => setIndex((i) => (i + by + urls.length) % urls.length), [urls.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, step]);

  const arrow = "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/30";
  return (
    <div role="dialog" aria-modal="true" aria-label={`Photo ${index + 1} of ${urls.length}`} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3" onClick={onClose}>
      <img src={urls[index]} alt="" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
      <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/30">
        <LuX className="h-5 w-5" aria-hidden />
      </button>
      {urls.length > 1 ? (
        <>
          <button type="button" aria-label="Previous photo" className={`${arrow} left-3`} onClick={(e) => (e.stopPropagation(), step(-1))}>
            <LuChevronLeft className="h-6 w-6" aria-hidden />
          </button>
          <button type="button" aria-label="Next photo" className={`${arrow} right-3`} onClick={(e) => (e.stopPropagation(), step(1))}>
            <LuChevronRight className="h-6 w-6" aria-hidden />
          </button>
        </>
      ) : null}
    </div>
  );
}

/** One video (uploaded or linked), or 1 to 4 photos in a grid. */
export default function PostMedia({ post }: { post: ApiFeedPost }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);

  if (post.video?.embedUrl) {
    return (
      <div className="aspect-video w-full bg-black">
        <iframe
          src={post.video.embedUrl}
          title={`Video shared by ${post.author.name}`}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          className="h-full w-full border-0"
        />
      </div>
    );
  }
  const video = post.media.find((m) => m.kind === "VIDEO");
  if (video) {
    return <video src={video.url} controls playsInline preload="metadata" className="aspect-video w-full bg-black object-contain" />;
  }
  const photos = post.media;
  if (photos.length === 0) return null;

  const single = photos.length === 1;
  return (
    <>
      <div className={`grid gap-0.5 ${single ? "grid-cols-1" : "grid-cols-2"}`}>
        {photos.map((m, i) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Open photo ${i + 1} of ${photos.length}`}
            className={`relative cursor-zoom-in overflow-hidden bg-[var(--rd-soft)] ${photos.length === 3 && i === 0 ? "col-span-2 aspect-[2/1]" : single ? "" : "aspect-square"}`}
          >
            <img
              src={m.url}
              alt=""
              loading="lazy"
              width={m.width ?? undefined}
              height={m.height ?? undefined}
              className={single ? "mx-auto h-auto max-h-[560px] w-full object-cover" : "absolute inset-0 h-full w-full object-cover"}
            />
          </button>
        ))}
      </div>
      {open !== null ? <Lightbox urls={photos.map((m) => m.url)} start={open} onClose={close} /> : null}
    </>
  );
}
