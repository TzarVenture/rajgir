"use client";

import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { chatApi, socketOrigin } from "@/lib/chat/client";

/**
 * Reuses the existing Socket.IO `/chat` gateway to keep vendor messages, stall updates,
 * approvals, reminders, and expiries live without manual refreshes.
 */
export function useVendorLive(onChange: () => void, vendorId?: string) {
  const changeRef = useRef(onChange);
  const vendorRef = useRef(vendorId);
  useEffect(() => {
    changeRef.current = onChange;
    vendorRef.current = vendorId;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = (payload?: { vendorId?: string }) => {
      if (vendorRef.current && payload?.vendorId && payload.vendorId !== vendorRef.current) return;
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
    socket.on("vendor:update", fire);
    return () => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);
}
