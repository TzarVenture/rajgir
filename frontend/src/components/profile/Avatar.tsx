"use client";

import { useState } from "react";
import { initialsOf, usablePhotoUrl } from "@/lib/profile/initials";

interface Props {
  name: string;
  /** Profile photo address. Missing, empty or broken: the person's initials are shown instead. */
  src?: string | null;
  /** Size, shape, colours and font of the circle (the same classes the initials circle used before). */
  className: string;
  /** Background colour etc. when it is not a fixed class (dashboard role colours). */
  style?: React.CSSProperties;
  /** Text to show instead of the computed initials when there is no photo (dashboards pass their own). */
  fallback?: string;
  /** How many initials to show (the chat uses one). */
  letters?: number;
  /** Extra content on top, such as an online dot (the circle must be `relative`). */
  children?: React.ReactNode;
}

/**
 * A person's picture. Shows their photo when they have one and it loads; otherwise their initials, so a person
 * without a photo, a deleted file or a blocked image host never leaves a broken image on screen.
 */
export function Avatar({ name, src, className, style, fallback, letters = 2, children }: Props) {
  const url = usablePhotoUrl(src);
  // Remember which address failed, so a new photo is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = url !== null && failed !== url;
  return (
    <span className={`${className} relative overflow-hidden`} style={style} aria-hidden>
      {showPhoto ? (
        // A plain <img>: photos are small (512px) and cached by Cloudflare, so no image-domain setup is needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(url)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        (fallback ?? initialsOf(name, letters))
      )}
      {children}
    </span>
  );
}
