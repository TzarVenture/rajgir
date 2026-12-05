"use client";

import { LuBan, LuX } from "react-icons/lu";
import type { ChatReply } from "@/lib/chat/types";

interface Props {
  reply: ChatReply;
  /** "You" or the other person's name. */
  senderLabel: string;
  /** Inside the dark bubble of my own message. */
  onDark?: boolean;
  /** Inside a message bubble: clicking jumps to the original message. */
  onJump?: () => void;
  /** Above the message box: shows a cancel button. */
  onCancel?: () => void;
}

/** The quoted message shown above a reply, and above the message box while writing one. */
export default function ReplyQuote({ reply, senderLabel, onDark, onJump, onCancel }: Props) {
  const text = reply.deleted ? "This message was removed" : (reply.body ?? "");
  const content = (
    <span className="min-w-0 flex-1">
      <span className={`block text-[12px] font-semibold ${onDark ? "text-white" : "text-[var(--rd-accent)]"}`}>{senderLabel}</span>
      <span className={`mt-0.5 flex items-center gap-1 text-[13px] ${onDark ? "text-white/80" : "text-[var(--rd-text)]"} ${reply.deleted ? "italic" : ""}`}>
        {reply.deleted ? <LuBan className="h-3 w-3 shrink-0" aria-hidden /> : null}
        <span className="line-clamp-2 break-words">{text}</span>
      </span>
    </span>
  );

  if (onCancel) {
    return (
      <div className="flex items-center gap-2 rounded-lg border-l-4 border-[var(--rd-accent)] bg-[var(--rd-soft)] px-3 py-2">
        {content}
        <button type="button" onClick={onCancel} aria-label="Cancel reply" className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-white hover:text-[var(--rd-ink)]">
          <LuX className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onJump}
      aria-label={`Replying to ${senderLabel}: ${text}. Show the original message`}
      className={`mb-1.5 flex w-full min-w-40 cursor-pointer items-center gap-2 rounded-lg border-l-4 px-2.5 py-1.5 text-left ${onDark ? "border-white/70 bg-white/10 hover:bg-white/15" : "border-[var(--rd-accent)] bg-[var(--rd-soft)] hover:bg-[#EFEFF2]"}`}
    >
      {content}
    </button>
  );
}
