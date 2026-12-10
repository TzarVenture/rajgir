"use client";

import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { chatApi, socketOrigin } from "@/lib/chat/client";

/**
 * Keeps the community page current without a reload. The server sends a small signal on the chat socket whenever
 * something changes for this person (a new join request, an answer, being removed, an edit); we just run
 * `onChange`, which re-reads the page data. Quiet when signed out or offline: the page still works on reload.
 */
export function useCommunityLive(onChange: () => void) {
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several signals can arrive together (approve = channel:new + community:update): refresh once.
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => changeRef.current(), 250);
    };
    const socket = io(`${socketOrigin()}/chat`, {
      transports: ["websocket", "polling"],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
      auth: (cb) => {
        chatApi
          .ticket()
          .then((t) => cb({ ticket: t.ticket }))
          .catch(() => cb({ ticket: "" }));
      },
    });
    let everReady = false;
    socket.on("ready", () => {
      if (everReady) fire(); // came back after a drop: catch up on anything missed
      everReady = true;
    });
    socket.on("community:update", fire);
    socket.on("channel:new", fire);
    socket.on("channel:removed", fire);
    return () => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);
}
