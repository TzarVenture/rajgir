"use client";

import { useEffect, useState } from "react";
import { chatApi } from "@/lib/chat/client";

const EVENT = "rajgir:chat-unread";

// The header renders this badge twice (desktop row and phone row): share one request between them.
let lastFetch = 0;

/** Called by the chat page whenever its unread total changes, so the header badge updates without a request. */
export function publishChatUnread(total: number): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: total }));
}

/**
 * Red unread count for the Chat menu item. Loads once, refreshes when the tab regains focus and every minute,
 * and is updated instantly by the chat page. Shows nothing when there is nothing unread or the request fails.
 */
export function ChatUnreadBadge() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const load = () => {
      if (Date.now() - lastFetch < 3000) return;
      lastFetch = Date.now();
      void chatApi
        .unread()
        .then((r) => publishChatUnread(r.unread))
        .catch(() => undefined);
    };
    void load();
    const timer = setInterval(load, 60_000);
    const onEvent = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(EVENT, onEvent);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(EVENT, onEvent);
      window.removeEventListener("focus", load);
    };
  }, []);

  if (count <= 0) return null;
  return (
    <span className="ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#E31B23] px-1.5 text-[11px] font-semibold leading-[18px] text-white" aria-label={`${count} unread chat messages`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
