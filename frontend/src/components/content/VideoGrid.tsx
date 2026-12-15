"use client";

import { useState } from "react";
import { LuExternalLink, LuPlay } from "react-icons/lu";
import type { ApiPublicMediaItem } from "@/lib/api";

/**
 * Videos. A YouTube / Vimeo / Cloudflare player loads only when the visitor presses play (faster pages, and no
 * third-party requests before then). Uploaded clips use the browser's own player.
 */
export function VideoGrid({ videos }: { videos: ApiPublicMediaItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((v) => (
        <li key={v.id} className="overflow-hidden rounded-card border border-charcoal-200 bg-white shadow-2xs">
          <Player video={v} />
          <div className="p-4">
            <h3 className="font-bold text-charcoal-900">{v.title}</h3>
            {v.caption ? <p className="mt-1 text-sm text-charcoal-600">{v.caption}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Player({ video }: { video: ApiPublicMediaItem }) {
  const [playing, setPlaying] = useState(false);

  if (video.source === "UPLOAD") {
    return <video src={video.url} controls preload="metadata" playsInline className="aspect-video w-full bg-black" aria-label={video.title ?? "Video"} />;
  }
  if (!video.embedUrl) {
    return (
      <a href={video.url} target="_blank" rel="noopener noreferrer" className="flex aspect-video w-full items-center justify-center gap-2 bg-charcoal-900 text-sm font-semibold text-white hover:bg-charcoal-800">
        Watch video <LuExternalLink className="h-4 w-4" aria-hidden />
      </a>
    );
  }
  if (playing) {
    return (
      <iframe
        src={`${video.embedUrl}${video.embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
        title={video.title ?? "Video"}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video w-full border-0 bg-black"
      />
    );
  }
  return (
    <button type="button" onClick={() => setPlaying(true)} className="group relative block aspect-video w-full overflow-hidden bg-charcoal-900" aria-label={`Play ${video.title ?? "video"}`}>
      {video.thumbnailUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={video.thumbnailUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
      ) : null}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-red text-white shadow-lg transition group-hover:scale-105">
          <LuPlay className="ml-1 h-7 w-7" aria-hidden />
        </span>
      </span>
    </button>
  );
}
