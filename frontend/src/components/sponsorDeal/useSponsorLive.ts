"use client";

import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { chatApi, socketOrigin } from "@/lib/chat/client";

/**
 * Reuses the existing Socket.IO `/chat` gateway to keep sponsor deal messages, terms, payments,
 * and unread counts live without manual refreshes. Quiet when signed out or offline.
 */
export function useSponsorLive(onChange: () => void) {
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => changeRef.current(), 200);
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
      if (everReady) fire();
      everReady = true;
    });
    socket.on("sponsor:update", fire);
    return () => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);
}
