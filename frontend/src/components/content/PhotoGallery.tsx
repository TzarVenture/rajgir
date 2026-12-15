"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuDownload, LuX } from "react-icons/lu";
import type { ApiPublicMediaItem } from "@/lib/api";

type Photo = ApiPublicMediaItem & { album?: { slug: string; title: string } | null };

/**
 * Photo grid with a full-screen viewer: arrow keys / swipe to move, Escape to close, focus returns to the photo
 * that was opened. Thumbnails load lazily.
 */
export function PhotoGallery({ photos, label }: { photos: Photo[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);

  const close = useCallback(() => {
    setOpen(null);
    opener.current?.focus();
  }, []);
  const step = useCallback((by: number) => setOpen((i) => (i === null ? i : (i + by + photos.length) % photos.length)), [photos.length]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    dialog.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, close, step]);

  const current = open === null ? null : photos[open];

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4" aria-label={label}>
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              className="group block aspect-square w-full overflow-hidden rounded-lg bg-charcoal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              onClick={(e) => {
                opener.current = e.currentTarget;
                setOpen(i);
              }}
              aria-label={`Open photo ${i + 1} of ${photos.length}${p.caption ? `: ${p.caption}` : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumbnailUrl ?? p.url} alt={p.caption ?? ""} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
            </button>
          </li>
        ))}
      </ul>

      {current && open !== null ? (
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label={`Photo ${open + 1} of ${photos.length}`}
          tabIndex={-1}
          className="fixed inset-0 z-[100] flex flex-col bg-black/95 text-white outline-none"
          onTouchStart={(e) => (touchX.current = e.touches[0]?.clientX ?? null)}
          onTouchEnd={(e) => {
            const start = touchX.current;
            const end = e.changedTouches[0]?.clientX;
            touchX.current = null;
            if (start !== null && end !== undefined && Math.abs(end - start) > 50) step(end < start ? 1 : -1);
          }}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="tabular-nums text-white/70">
              {open + 1} / {photos.length}
            </span>
            <div className="flex items-center gap-2">
              <a href={current.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-btn px-3 font-semibold hover:bg-white/10">
                <LuDownload className="h-4 w-4" aria-hidden /> Full size
              </a>
              <button type="button" onClick={close} aria-label="Close" className="inline-flex h-10 w-10 items-center justify-center rounded-btn hover:bg-white/10">
                <LuX className="h-5 w-5" aria-hidden />
              </button>
            </div>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={current.id} src={current.url} alt={current.caption ?? ""} className="max-h-full max-w-full object-contain" />
            {photos.length > 1 ? (
              <>
                <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-1 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:inline-flex">
                  <LuChevronLeft className="h-6 w-6" aria-hidden />
                </button>
                <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-1 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:inline-flex">
                  <LuChevronRight className="h-6 w-6" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
          <p className="min-h-12 px-4 py-3 text-center text-sm text-white/80">
            {current.caption}
            {current.album ? <span className="text-white/60">{current.caption ? " · " : ""}{current.album.title}</span> : null}
          </p>
        </div>
      ) : null}
    </>
  );
}
