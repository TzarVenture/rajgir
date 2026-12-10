"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { chatApi, socketOrigin } from "@/lib/chat/client";
import type { ChatMessage } from "@/lib/chat/types";

export type ConnectionState = "connecting" | "online" | "offline";

interface Handlers {
  onMessage(message: ChatMessage): void;
  onDeleted(channelId: string, messageId: string): void;
  /** A new direct chat appeared, or the connection came back: refresh the lists. */
  onResync(): void;
  /** I was removed from this conversation (left, removed by the owner, or the community was deleted). */
  onRemoved?(channelId: string): void;
  /** The other person read the chat up to `readAt`. */
  onRead(channelId: string, userId: string, readAt: string): void;
  /** The other person started or stopped typing. */
  onTyping(channelId: string, userId: string, typing: boolean): void;
  /** Someone I chat with came online or went offline. */
  onPresence(userId: string, online: boolean): void;
  /** Everyone I chat with who is online right now (sent after every (re)connect). */
  onPresenceSnapshot(onlineUserIds: string[]): void;
}

/**
 * One WebSocket for the whole chat page. Each (re)connect asks the server for a fresh 60-second ticket, so a
 * long-lived tab keeps working. Messages are saved by the API first; after a drop, onResync reloads history so
 * nothing is missed.
 */
export function useChatSocket(handlers: Handlers) {
  const [state, setState] = useState<ConnectionState>("connecting");
  const socketRef = useRef<Socket | null>(null);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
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
    socketRef.current = socket;
    let everConnected = false;

    function askPresence() {
      socket.emit("presence:query", (res?: { online?: string[] }) => handlersRef.current.onPresenceSnapshot(res?.online ?? []));
    }

    socket.on("ready", () => {
      setState("online");
      if (everConnected) handlersRef.current.onResync();
      everConnected = true;
      askPresence();
    });
    socket.on("disconnect", () => setState("offline"));
    socket.on("connect_error", () => setState("offline"));
    socket.on("chat:error", () => setState("offline"));
    socket.on("message:new", (m: ChatMessage) => handlersRef.current.onMessage(m));
    socket.on("message:deleted", (d: { channelId: string; messageId: string }) => handlersRef.current.onDeleted(d.channelId, d.messageId));
    socket.on("channel:new", () => {
      handlersRef.current.onResync();
      askPresence();
    });
    // A community I am in changed (renamed, member count) or I was taken out of one.
    socket.on("community:update", () => handlersRef.current.onResync());
    socket.on("channel:removed", (d: { channelId: string }) => {
      const { onRemoved, onResync } = handlersRef.current;
      if (onRemoved) onRemoved(d.channelId);
      else onResync();
    });
    socket.on("channel:read", (d: { channelId: string; userId: string; readAt: string }) => handlersRef.current.onRead(d.channelId, d.userId, d.readAt));
    socket.on("typing", (d: { channelId: string; userId: string; typing: boolean }) => handlersRef.current.onTyping(d.channelId, d.userId, d.typing));
    socket.on("presence:update", (d: { userId: string; online: boolean }) => handlersRef.current.onPresence(d.userId, d.online));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  /** Sends over the socket; resolves with the saved message or throws a readable error. */
  const send = useCallback((channelId: string, body: string, replyToId?: string): Promise<ChatMessage> => {
    return new Promise((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) return reject(new Error("You are offline. Reconnecting..."));
      socket.timeout(10000).emit("message:send", { channelId, body, replyToId }, (err: Error | null, res?: { ok: boolean; message?: ChatMessage; error?: string }) => {
        if (err || !res) return reject(new Error("The message may not have been sent. Check the conversation and try again."));
        if (res.ok && res.message) return resolve(res.message);
        reject(new Error(res.error || "Could not send the message."));
      });
    });
  }, []);

  /** Lets the other person see "typing..." (not saved, silently dropped when offline). */
  const sendTyping = useCallback((channelId: string, typing: boolean) => {
    const socket = socketRef.current;
    if (socket?.connected) socket.volatile.emit("typing", { channelId, typing });
  }, []);

  return { state, send, sendTyping };
}
