"use client";

import { useState } from "react";
import { linkParts } from "@/lib/feed/format";

export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {linkParts(text).map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[var(--rd-accent-dark)] underline underline-offset-2">
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** The text of a post: long ones are clamped to six lines with "See more". */
export default function PostText({ text, full }: { text: string; full?: boolean }) {
  const long = text.length > 320 || text.split("\n").length > 6;
  const [open, setOpen] = useState(false);
  const clamp = long && !open && !full;
  return (
    <div className="px-4 pb-3 sm:px-5">
      <p className={`whitespace-pre-wrap break-words text-[15px] leading-6 text-[var(--rd-ink)] ${clamp ? "line-clamp-6" : ""}`}>
        <LinkedText text={text} />
      </p>
      {clamp ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-1 cursor-pointer text-[13px] font-medium text-[var(--rd-mute)] hover:text-[var(--rd-ink)]">
          See more
        </button>
      ) : null}
    </div>
  );
}
