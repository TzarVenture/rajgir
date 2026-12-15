"use client";

import { useState } from "react";
import { LuExternalLink, LuPlay } from "react-icons/lu";
import type { ApiPublicMediaItem } from "@/lib/api";

/**
 * Community spotlights: YouTube videos, Instagram posts/reels, and creator-shared photos
 * published by Admin, with creator @handle attribution.
 */
export function CommunityGrid({ items }: { items: ApiPublicMediaItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li key={item.id} className="overflow-hidden rounded-card border border-charcoal-200 bg-white shadow-2xs flex flex-col">
          <CommunityMedia item={item} />
          <div className="p-4 space-y-1 flex-1 flex flex-col justify-between">
            <div>
              {item.creatorHandle ? (
                <p className="text-xs font-bold text-brand-red">{item.creatorHandle}</p>
              ) : null}
              <h3 className="font-bold text-charcoal-900">{item.title}</h3>
              {item.caption ? <p className="mt-1 text-sm text-charcoal-600">{item.caption}</p> : null}
            </div>
            {item.source !== "UPLOAD" ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-charcoal-600 hover:text-brand-red"
              >
                Open original post <LuExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function CommunityMedia({ item }: { item: ApiPublicMediaItem }) {
  const [playing, setPlaying] = useState(false);

  if (item.kind === "IMAGE" && (item.source === "UPLOAD" || item.source === "LINK")) {
    return (
      <div className="aspect-video w-full overflow-hidden bg-charcoal-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.url} alt={item.title ?? "Community photo"} loading="lazy" className="h-full w-full object-cover" />
      </div>
    );
  }

  if (item.source === "UPLOAD") {
    return <video src={item.url} controls preload="metadata" playsInline className="aspect-video w-full bg-black" aria-label={item.title ?? "Video"} />;
  }

  if (item.embedUrl && item.url.includes("instagram.com")) {
    return (
      <iframe
        src={item.embedUrl}
        title={item.title ?? "Instagram post"}
        loading="lazy"
        className="h-[340px] w-full border-0 bg-white"
      />
    );
  }

  if (item.embedUrl) {
    if (playing) {
      return (
        <iframe
          src={`${item.embedUrl}${item.embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
          title={item.title ?? "Video"}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full border-0 bg-black"
        />
      );
    }
    return (
      <button type="button" onClick={() => setPlaying(true)} className="group relative block aspect-video w-full overflow-hidden bg-charcoal-900" aria-label={`Play ${item.title ?? "video"}`}>
        {item.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
        ) : null}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-red text-white shadow-lg transition group-hover:scale-105">
            <LuPlay className="ml-1 h-6 w-6" aria-hidden />
          </span>
        </span>
      </button>
    );
  }

  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex aspect-video w-full items-center justify-center gap-2 bg-charcoal-900 text-sm font-semibold text-white hover:bg-charcoal-800">
      View highlight <LuExternalLink className="h-4 w-4" aria-hidden />
    </a>
  );
}
