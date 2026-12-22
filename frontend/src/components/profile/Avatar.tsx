"use client";

import { useState } from "react";
import { hasName, initialsOf, softToneFor, usablePhotoUrl } from "@/lib/profile/initials";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

/** The only sizes used anywhere: 32, 36, 44, 64 and 128 px. */
const SIZES: Record<AvatarSize, string> = {
  xs: "h-8 w-8 text-[11px]",
  sm: "h-9 w-9 text-[13px]",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-xl",
  xl: "h-32 w-32 text-4xl",
};

interface Props {
  /** The person's name: used for the initials. Always shown in text next to the avatar, so this is decorative. */
  name: string | null | undefined;
  /** Profile photo address. Missing, empty, blocked or broken: the initials are shown instead. */
  src?: string | null;
  size?: AvatarSize;
  /** `soft` (default): pastel colour per person. `brand`: the brand red, for the signed-in person's own account menus. */
  tone?: "soft" | "brand";
  /** How many initials to show. */
  letters?: number;
  /** Extra classes for layout only (such as `self-start` or a ring). Size and colour come from `size` and `tone`. */
  className?: string;
  /** Extra content on top, such as an online dot. */
  children?: React.ReactNode;
}

/**
 * A person's picture, the same everywhere in the app. Shows their photo when they have one and it loads; otherwise
 * their initials on a soft colour; with no name at all, a plain person shape. A missing photo, a deleted file, a
 * blocked image host or photo storage that is not set up never leaves a broken image on screen.
 */
export function Avatar({ name, src, size = "sm", tone = "soft", letters = 2, className = "", children }: Props) {
  const url = usablePhotoUrl(src);
  // Remember which address failed, so a new photo is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = url !== null && failed !== url;
  const named = hasName(name);
  const colours = tone === "brand" ? undefined : softToneFor(name);
  return (
    <span
      className={`relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold ${SIZES[size]} ${tone === "brand" ? "bg-brand-red text-white" : ""} ${className}`}
      style={colours ? { backgroundColor: colours.background, color: colours.color } : undefined}
      aria-hidden
    >
      {showPhoto ? (
        // A plain <img>: photos are small (512px) and cached by Cloudflare, so no image-domain setup is needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(url)} className="absolute inset-0 h-full w-full object-cover" />
      ) : named ? (
        initialsOf(name, letters)
      ) : (
        <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="currentColor" focusable="false">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
        </svg>
      )}
      {children}
    </span>
  );
}
