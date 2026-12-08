"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { LuSend, LuSmile } from "react-icons/lu";
import { MAX_MESSAGE_LENGTH, type ChatReply } from "@/lib/chat/types";
import ReplyQuote from "./ReplyQuote";

// Loaded only when the picker is opened, so it never weighs down the page.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => <div className="h-[350px] w-[300px] rounded-xl bg-[var(--rd-soft)]" aria-hidden />,
});

interface Props {
  disabled: boolean;
  /** The message being replied to (shown above the box). */
  reply: { preview: ChatReply; label: string } | null;
  onCancelReply: () => void;
  /** Called at once with the text; the parent shows it straight away and reports failures on the message itself. */
  onSend: (body: string) => void;
  /** Start/stop "typing..." for the other person. */
  onTyping: (typing: boolean) => void;
}

const TYPING_REPEAT_MS = 2500;
const TYPING_IDLE_MS = 3000;

/** Message box with reply bar, emoji picker and typing signals. Enter sends, Shift+Enter adds a line. */
export default function Composer({ disabled, reply, onCancelReply, onSend, onTyping }: Props) {
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const lastTyping = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingRef = useRef(onTyping);
  useEffect(() => {
    typingRef.current = onTyping;
  });

  // Focus the box when a reply starts, and stop "typing..." when this composer goes away (switching chats).
  useEffect(() => {
    if (reply) boxRef.current?.focus();
  }, [reply]);
  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (lastTyping.current) typingRef.current(false);
    },
    [],
  );

  /** Grow the box with its text (up to its max height). */
  function autoGrow(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  function signalTyping() {
    const now = Date.now();
    if (now - lastTyping.current > TYPING_REPEAT_MS) {
      lastTyping.current = now;
      onTyping(true);
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }

  function stopTyping() {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (lastTyping.current) onTyping(false);
    lastTyping.current = 0;
  }

  function submit() {
    const body = text.trim();
    if (!body || disabled) return;
    stopTyping();
    setEmojiOpen(false);
    onSend(body);
    setText("");
    if (boxRef.current) boxRef.current.style.height = "auto";
  }

  function insertEmoji(emoji: string) {
    const el = boxRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, MAX_MESSAGE_LENGTH);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  return (
    <form
      aria-label="Send a message"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="relative shrink-0 border-t border-[var(--rd-line)] bg-white px-3 py-3 sm:px-6"
    >
      <div className="w-full">
      {reply ? (
        <div className="mb-2">
          <ReplyQuote reply={reply.preview} senderLabel={reply.label} onCancel={onCancelReply} />
        </div>
      ) : null}
      {emojiOpen ? (
        <div className="absolute bottom-full left-0 z-20 mb-2 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[var(--rd-line)] shadow-lg">
          <EmojiPicker onEmojiClick={(d) => insertEmoji(d.emoji)} width="100%" height={350} lazyLoadEmojis skinTonesDisabled previewConfig={{ showPreview: false }} />
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => setEmojiOpen((o) => !o)}
          aria-label="Add an emoji"
          aria-expanded={emojiOpen}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--rd-text)] hover:bg-[var(--rd-soft)] hover:text-[var(--rd-ink)]"
        >
          <LuSmile className="h-5 w-5" aria-hidden />
        </button>
        <textarea
          ref={boxRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value.slice(0, MAX_MESSAGE_LENGTH));
            autoGrow(e.target);
            if (e.target.value.trim()) signalTyping();
            else stopTyping();
          }}
          onBlur={stopTyping}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
            if (e.key === "Escape") {
              if (emojiOpen) setEmojiOpen(false);
              else if (reply) onCancelReply();
            }
          }}
          rows={1}
          aria-label="Message"
          placeholder={disabled ? "Reconnecting…" : "Message"}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border border-[var(--rd-line)] bg-white px-3 py-2 text-[16px] text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15 sm:text-[14px]"
        />
        <button
          type="submit"
          disabled={!text.trim() || disabled}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--rd-accent)] text-white transition hover:bg-[var(--rd-accent-dark)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <LuSend className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {text.length > MAX_MESSAGE_LENGTH - 100 ? (
        <p className="mt-1 text-right text-[12px] text-[var(--rd-mute)]">
          {text.length}/{MAX_MESSAGE_LENGTH}
        </p>
      ) : null}
      </div>
    </form>
  );
}
