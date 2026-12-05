"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft, LuBan, LuCheck, LuCheckCheck, LuCircleAlert, LuClock, LuEraser, LuEllipsisVertical, LuFlag, LuHash, LuLock, LuReply, LuSearch, LuTrash2, LuVolume2, LuVolumeX, LuX } from "react-icons/lu";
import { chatApi } from "@/lib/chat/client";
import type { ChatChannel, ChatMe, ChatMessage, ChatPerson } from "@/lib/chat/types";
import Composer from "./Composer";
import ReplyQuote from "./ReplyQuote";
import ReportDialog from "./ReportDialog";
import { publishChatUnread } from "./ChatUnreadBadge";
import { playMessageSound, setSoundEnabled, soundEnabled } from "./chatSound";
import { useChatSocket } from "./useChatSocket";

interface Thread {
  messages: ChatMessage[];
  hasMore: boolean;
  loaded: boolean;
}

const EMPTY: Thread = { messages: [], hasMore: false, loaded: false };

/** What is needed to send a message again after it failed. */
interface PendingSend {
  channelId: string;
  body: string;
  replyTo: ChatMessage | null;
}

/** Adds a message in time order, ignoring one we already have (a sender gets it both as the reply and as the broadcast). */
function addMessage(list: ChatMessage[], m: ChatMessage): ChatMessage[] {
  if (list.some((x) => x.id === m.id)) return list;
  const next = [...list, m];
  next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return next;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });

export default function ChatApp({ me }: { me: ChatMe }) {
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [directs, setDirects] = useState<ChatChannel[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const [listOpen, setListOpen] = useState(true); // phones: list or conversation
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [typing, setTyping] = useState<Record<string, boolean>>({});
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(() => (typeof window === "undefined" ? true : soundEnabled()));
  const activeRef = useRef<string | null>(null);
  const pendingRef = useRef(new Map<string, PendingSend>());
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const localCounter = useRef(0);

  const all = useMemo(() => [...channels, ...directs], [channels, directs]);
  const active = all.find((c) => c.id === activeId) ?? null;

  // Keep the Chat menu badge in step with what this page knows.
  useEffect(() => {
    publishChatUnread(all.reduce((sum, c) => sum + c.unread, 0));
  }, [all]);

  const refreshLists = useCallback(
    () =>
      chatApi
        .channels()
        .then((res) => {
          setChannels(res.channels);
          setDirects(res.directs);
          setLoadError(null);
          setActiveId((cur) => cur ?? res.channels[0]?.id ?? res.directs[0]?.id ?? null);
        })
        .catch((e: Error) => setLoadError(e.message)),
    [],
  );

  const loadThread = useCallback(
    (id: string, before?: string) =>
      chatApi
        .messages(id, before)
        .then((res) => {
          setThreads((t) => {
            const cur = t[id] ?? EMPTY;
            // Messages still being sent (or that failed) live only in the browser: keep them.
            const local = cur.messages.filter((m) => m.local);
            const merged = before ? [...res.messages, ...cur.messages] : [...res.messages.reduce(addMessage, cur.loaded ? cur.messages.filter((m) => !m.local) : []), ...local];
            return { ...t, [id]: { messages: merged, hasMore: before ? res.hasMore : res.hasMore || (cur.loaded && cur.hasMore), loaded: true } };
          });
        })
        .catch((e: Error) => setLoadError(e.message)),
    [],
  );

  const markRead = useCallback((id: string) => {
    const clear = (l: ChatChannel[]) => l.map((c) => (c.id === id ? { ...c, unread: 0 } : c));
    void chatApi
      .read(id)
      .catch(() => undefined)
      .then(() => {
        setChannels(clear);
        setDirects(clear);
      });
  }, []);

  const socket = useChatSocket({
    onMessage: (m) => {
      setThreads((t) => ({ ...t, [m.channelId]: { ...(t[m.channelId] ?? EMPTY), messages: addMessage((t[m.channelId] ?? EMPTY).messages, m) } }));
      if (m.sender?.id === me.id) return;
      setTyping((t) => ({ ...t, [m.channelId]: false }));
      // A chime unless the person is already looking at this very conversation.
      if (document.hidden || m.channelId !== activeRef.current) playMessageSound();
      if (m.channelId === activeRef.current) {
        markRead(m.channelId);
      } else {
        const bump = (l: ChatChannel[]) => l.map((c) => (c.id === m.channelId ? { ...c, unread: c.unread + 1 } : c));
        setChannels(bump);
        setDirects(bump);
      }
    },
    onDeleted: (channelId, messageId) =>
      setThreads((t) => {
        const cur = t[channelId];
        if (!cur) return t;
        const hide = (m: ChatMessage): ChatMessage => (m.id === messageId ? { ...m, deleted: true, body: null } : m);
        // Messages that quote the removed one lose the quoted text too.
        const hideQuote = (m: ChatMessage): ChatMessage => (m.replyTo?.id === messageId ? { ...m, replyTo: { ...m.replyTo, deleted: true, body: null } } : m);
        return { ...t, [channelId]: { ...cur, messages: cur.messages.map((m) => hideQuote(hide(m))) } };
      }),
    onResync: () => {
      void refreshLists();
      if (activeRef.current) void loadThread(activeRef.current);
    },
    onRead: (channelId, userId, readAt) => setDirects((l) => l.map((c) => (c.id === channelId && c.peer?.id === userId ? { ...c, peerReadAt: readAt } : c))),
    onTyping: (channelId, _userId, isTyping) => {
      const timers = typingTimers.current;
      const old = timers.get(channelId);
      if (old) clearTimeout(old);
      setTyping((t) => ({ ...t, [channelId]: isTyping }));
      // If the "stopped typing" signal is lost, do not leave "typing..." on screen forever.
      if (isTyping) timers.set(channelId, setTimeout(() => setTyping((t) => ({ ...t, [channelId]: false })), 5000));
    },
    onPresence: (userId, isOnline) =>
      setOnline((prev) => {
        const next = new Set(prev);
        if (isOnline) next.add(userId);
        else next.delete(userId);
        return next;
      }),
    onPresenceSnapshot: (ids) => setOnline(new Set(ids)),
  });
  const { send: socketSend, sendTyping } = socket;

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  useEffect(() => {
    const timers = typingTimers.current;
    return () => timers.forEach((t) => clearTimeout(t));
  }, []);

  useEffect(() => {
    activeRef.current = activeId;
    if (!activeId) return;
    if (!threads[activeId]?.loaded) void loadThread(activeId);
    markRead(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  function open(id: string) {
    setActiveId(id);
    setListOpen(false);
    setReplyTo(null);
    setMenuOpen(false);
  }

  /** Shows the message at once, then confirms it (or marks it failed with a Retry button). */
  const sendMessage = useCallback(
    (channelId: string, body: string, quoted: ChatMessage | null, retryOf?: string) => {
      const localId = `local-${Date.now()}-${++localCounter.current}`;
      const optimistic: ChatMessage = {
        id: localId,
        channelId,
        body,
        deleted: false,
        createdAt: new Date().toISOString(),
        sender: { id: me.id, name: me.name, staff: me.staff },
        replyTo: quoted ? { id: quoted.id, body: quoted.body, deleted: quoted.deleted, sender: quoted.sender ? { id: quoted.sender.id, name: quoted.sender.name } : null } : null,
        local: { status: "sending" },
      };
      pendingRef.current.set(localId, { channelId, body, replyTo: quoted });
      setThreads((t) => {
        const cur = t[channelId] ?? EMPTY;
        const kept = retryOf ? cur.messages.filter((m) => m.id !== retryOf) : cur.messages;
        return { ...t, [channelId]: { ...cur, messages: [...kept, optimistic] } };
      });
      if (retryOf) pendingRef.current.delete(retryOf);

      socketSend(channelId, body, quoted?.id)
        .then((saved) => {
          pendingRef.current.delete(localId);
          setThreads((t) => {
            const cur = t[channelId] ?? EMPTY;
            return { ...t, [channelId]: { ...cur, messages: addMessage(cur.messages.filter((m) => m.id !== localId), saved) } };
          });
        })
        .catch((e: Error) =>
          setThreads((t) => {
            const cur = t[channelId] ?? EMPTY;
            return { ...t, [channelId]: { ...cur, messages: cur.messages.map((m) => (m.id === localId ? { ...m, local: { status: "failed" as const, error: e.message } } : m)) } };
          }),
        );
    },
    [me.id, me.name, me.staff, socketSend],
  );

  function retry(failed: ChatMessage) {
    const p = pendingRef.current.get(failed.id);
    if (p) sendMessage(p.channelId, p.body, p.replyTo, failed.id);
  }

  function jumpTo(messageId: string) {
    const el = document.getElementById(`msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setHighlightId(messageId);
    setTimeout(() => setHighlightId((cur) => (cur === messageId ? null : cur)), 1600);
  }

  const thread = (activeId && threads[activeId]) || EMPTY;
  const peerOnline = active?.peer ? online.has(active.peer.id) : false;
  const peerTyping = active ? Boolean(typing[active.id]) : false;

  return (
    <div className="rd overflow-hidden rounded-xl border border-[var(--rd-line)] bg-white md:grid md:h-[calc(100vh-220px)] md:min-h-[520px] md:grid-cols-[340px_1fr]">
      {/* Conversation list */}
      <aside aria-label="Conversations" className={`${listOpen ? "block" : "hidden"} h-[70vh] overflow-y-auto border-[var(--rd-line)] bg-[var(--rd-soft)] md:block md:h-auto md:border-r`}>
        <PeopleSearch
          query={query}
          setQuery={setQuery}
          onPick={async (p) => {
            try {
              const { channelId } = await chatApi.direct(p.id);
              await refreshLists();
              setQuery("");
              open(channelId);
            } catch (e) {
              setLoadError((e as Error).message);
            }
          }}
        />
        {loadError ? (
          // On phones the conversation pane is hidden while the list shows, so errors must appear here too.
          <p role="alert" className="mx-3 mt-2 rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A] md:hidden">
            {loadError}
          </p>
        ) : null}
        {query.trim() === "" ? (
          <>
            {channels.length > 0 ? (
              <>
                <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--rd-mute)]">Channels</p>
                <ul className="px-2 pb-2">
                  {channels.map((c) => (
                    <ConversationRow key={c.id} channel={c} active={c.id === activeId} online={false} typing={false} onOpen={() => open(c.id)} />
                  ))}
                </ul>
              </>
            ) : null}
            <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--rd-mute)]">Messages</p>
            <ul className="px-2 pb-4">
              {directs.map((c) => (
                <ConversationRow key={c.id} channel={c} active={c.id === activeId} online={c.peer ? online.has(c.peer.id) : false} typing={Boolean(typing[c.id])} onOpen={() => open(c.id)} />
              ))}
              {directs.length === 0 ? <li className="px-3 py-2 text-[13px] text-[var(--rd-mute)]">No conversations yet. Search for a person above to start one.</li> : null}
            </ul>
          </>
        ) : null}
      </aside>

      {/* Conversation */}
      <section aria-label="Conversation" className={`${listOpen ? "hidden" : "flex"} h-[70vh] min-w-0 flex-col md:flex md:h-auto`}>
        {active ? (
          <>
            <header className="relative flex items-center gap-2 border-b border-[var(--rd-line)] px-4 py-3">
              <button type="button" onClick={() => setListOpen(true)} aria-label="Back to conversations" className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)] md:hidden">
                <LuArrowLeft className="h-4 w-4" aria-hidden />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[var(--rd-ink)]">{active.kind === "DIRECT" ? active.name : `# ${active.name}`}</p>
                {active.kind === "DIRECT" ? (
                  peerTyping ? (
                    <p className="text-[13px] font-medium text-[#E31B23]" aria-live="polite">
                      typing...
                    </p>
                  ) : peerOnline ? (
                    <p className="flex items-center gap-1.5 text-[13px] text-[var(--rd-mute)]">
                      <span className="h-2 w-2 rounded-full bg-[#12B76A]" aria-hidden /> Online
                    </p>
                  ) : null
                ) : active.description ? (
                  <p className="truncate text-[13px] text-[var(--rd-mute)]">{active.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Conversation options"
                aria-expanded={menuOpen}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]"
              >
                <LuEllipsisVertical className="h-4 w-4" aria-hidden />
              </button>
              {menuOpen ? (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden />
                  <ul role="menu" className="absolute right-3 top-12 z-20 w-52 rounded-lg border border-[var(--rd-line)] bg-white py-1 shadow-lg">
                    <MenuItem
                      icon={soundOn ? <LuVolume2 className="h-4 w-4" aria-hidden /> : <LuVolumeX className="h-4 w-4" aria-hidden />}
                      label={soundOn ? "Mute message sound" : "Unmute message sound"}
                      onClick={() => {
                        setSoundEnabled(!soundOn);
                        setSoundOn(!soundOn);
                        setMenuOpen(false);
                      }}
                    />
                    {active.kind === "DIRECT" && active.peer ? (
                      <>
                        <MenuItem
                          icon={<LuEraser className="h-4 w-4" aria-hidden />}
                          label="Clear chat"
                          onClick={async () => {
                            setMenuOpen(false);
                            if (!window.confirm("Clear this chat? The messages disappear for you only; the other person keeps them.")) return;
                            try {
                              await chatApi.clear(active.id);
                              setThreads((t) => ({ ...t, [active.id]: { messages: [], hasMore: false, loaded: true } }));
                              setReplyTo(null);
                            } catch (e) {
                              setLoadError((e as Error).message);
                            }
                          }}
                        />
                        <MenuItem
                          icon={<LuFlag className="h-4 w-4" aria-hidden />}
                          label="Report"
                          onClick={() => {
                            setMenuOpen(false);
                            setReportOpen(true);
                          }}
                        />
                        <MenuItem
                          icon={<LuBan className="h-4 w-4" aria-hidden />}
                          label="Block"
                          danger
                          onClick={async () => {
                            setMenuOpen(false);
                            if (!active.peer || !window.confirm(`Block ${active.peer.name}? They will not be able to message you.`)) return;
                            try {
                              await chatApi.block(active.peer.id);
                              setLoadError(null);
                              setActiveId(null);
                              setListOpen(true);
                              void refreshLists();
                            } catch (e) {
                              setLoadError((e as Error).message);
                            }
                          }}
                        />
                      </>
                    ) : null}
                  </ul>
                </>
              ) : null}
            </header>

            {socket.state !== "online" ? (
              <p role="status" className="bg-[#FFF7E0] px-4 py-1.5 text-[13px] text-[#7A5B00]">
                {socket.state === "connecting" ? "Connecting..." : "Offline. Trying to reconnect. Messages you send will show a Retry button if they fail."}
              </p>
            ) : null}
            {loadError ? (
              <p role="alert" className="bg-[#FDECEC] px-4 py-1.5 text-[13px] text-[#B4141A]">
                {loadError}
              </p>
            ) : null}

            <MessageList
              me={me}
              thread={thread}
              direct={active.kind === "DIRECT"}
              peerReadAt={active.peerReadAt}
              highlightId={highlightId}
              onLoadOlder={() => thread.messages[0] && void loadThread(active.id, thread.messages[0].id)}
              onReply={(m) => setReplyTo(m)}
              onJump={jumpTo}
              onRetry={retry}
              onRemove={async (id) => {
                try {
                  await chatApi.remove(id);
                } catch (e) {
                  setLoadError((e as Error).message);
                }
              }}
            />

            {active.canPost ? (
              <Composer
                key={active.id}
                disabled={false}
                reply={replyTo && replyTo.channelId === active.id ? { preview: { id: replyTo.id, body: replyTo.body, deleted: replyTo.deleted, sender: replyTo.sender }, label: replyTo.sender?.id === me.id ? "You" : (replyTo.sender?.name ?? "Former member") } : null}
                onCancelReply={() => setReplyTo(null)}
                onTyping={(isTyping) => active.kind === "DIRECT" && sendTyping(active.id, isTyping)}
                onSend={(body) => {
                  sendMessage(active.id, body, replyTo && replyTo.channelId === active.id ? replyTo : null);
                  setReplyTo(null);
                }}
              />
            ) : (
              <p className="flex items-center gap-2 border-t border-[var(--rd-line)] px-4 py-3 text-[13px] text-[var(--rd-mute)]">
                <LuLock className="h-4 w-4" aria-hidden /> Only the organisers can post here.
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-center text-[14px] text-[var(--rd-mute)]">
            {loadError ?? "Select a conversation, or search for a person by name to start one."}
          </div>
        )}
      </section>

      {reportOpen && active?.peer ? <ReportDialog channelId={active.id} personName={active.peer.name} onClose={() => setReportOpen(false)} /> : null}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <li role="none">
      <button type="button" role="menuitem" onClick={onClick} className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-[var(--rd-soft)] ${danger ? "text-[#B4141A]" : "text-[var(--rd-ink)]"}`}>
        {icon}
        {label}
      </button>
    </li>
  );
}

function ConversationRow({ channel, active, online, typing, onOpen }: { channel: ChatChannel; active: boolean; online: boolean; typing: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? "true" : undefined}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-[14px] transition-colors ${active ? "bg-white font-semibold text-[var(--rd-ink)] shadow-[0_1px_2px_rgba(22,22,26,.06)]" : "text-[var(--rd-text)] hover:bg-white"}`}
      >
        {channel.kind === "DIRECT" ? (
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[11px] font-semibold uppercase text-white" aria-hidden>
            {channel.name.charAt(0)}
            {online ? <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--rd-soft)] bg-[#12B76A]" /> : null}
          </span>
        ) : channel.kind === "ROLE" ? (
          <LuLock className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
        ) : (
          <LuHash className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{channel.name}</span>
          {typing ? <span className="block text-[12px] font-medium text-[#E31B23]">typing...</span> : null}
        </span>
        {online ? <span className="sr-only">Online</span> : null}
        {channel.unread > 0 ? (
          <span className="rounded-full bg-[#E31B23] px-1.5 text-[11px] font-semibold leading-5 text-white" aria-label={`${channel.unread} unread`}>
            {channel.unread > 99 ? "99+" : channel.unread}
          </span>
        ) : null}
      </button>
    </li>
  );
}

interface MessageListProps {
  me: ChatMe;
  thread: Thread;
  direct: boolean;
  peerReadAt: string | null;
  highlightId: string | null;
  onLoadOlder: () => void;
  onReply: (m: ChatMessage) => void;
  onJump: (id: string) => void;
  onRetry: (m: ChatMessage) => void;
  onRemove: (id: string) => void;
}

function MessageList({ me, thread, direct, peerReadAt, highlightId, onLoadOlder, onReply, onJump, onRetry, onRemove }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const count = thread.messages.length;
  const lastId = thread.messages[count - 1]?.id;

  useEffect(() => {
    if (stick.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId, count]);

  return (
    <ul
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
    >
      {thread.hasMore ? (
        <li className="text-center">
          <button type="button" onClick={onLoadOlder} className="cursor-pointer text-[13px] font-medium text-[var(--rd-text)] underline-offset-2 hover:underline">
            Load earlier messages
          </button>
        </li>
      ) : null}
      {thread.loaded && count === 0 ? <li className="py-10 text-center text-[14px] text-[var(--rd-mute)]">No messages yet. Say hello.</li> : null}
      {thread.messages.map((m, i) => {
        const prev = thread.messages[i - 1];
        const newDay = !prev || day(prev.createdAt) !== day(m.createdAt);
        const mine = m.sender?.id === me.id;
        const name = m.sender?.name ?? "Former member";
        const canAct = !m.deleted && !m.local;
        return (
          <li key={m.id} id={`msg-${m.id}`} className={`-mx-2 rounded-lg px-2 py-1 transition-colors duration-500 ${highlightId === m.id ? "bg-[#FFF3C4]" : ""}`}>
            {newDay ? <p className="mb-2 text-center text-[12px] text-[var(--rd-mute)]">{day(m.createdAt)}</p> : null}
            <div className="group flex gap-3">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold uppercase text-white ${m.sender?.staff ? "bg-[#E31B23]" : "bg-[var(--rd-ink)]"}`} aria-hidden>
                {name.charAt(0)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center text-[13px]">
                  <span className="font-semibold text-[var(--rd-ink)]">{name}</span>
                  {m.sender?.staff ? <span className="ml-1.5 rounded bg-[#FDECEC] px-1.5 py-px text-[11px] font-semibold text-[#E31B23]">Organiser</span> : null}
                  <span className="ml-2 text-[var(--rd-mute)]">{time(m.createdAt)}</span>
                  {mine && direct && !m.deleted ? <Ticks message={m} peerReadAt={peerReadAt} /> : null}
                </p>
                {m.replyTo ? <ReplyQuote reply={m.replyTo} senderLabel={m.replyTo.sender?.id === me.id ? "You" : (m.replyTo.sender?.name ?? "Former member")} onJump={() => onJump(m.replyTo!.id)} /> : null}
                {m.deleted ? (
                  <p className="text-[14px] italic text-[var(--rd-mute)]">Message removed</p>
                ) : (
                  <p className={`whitespace-pre-wrap break-words text-[14px] leading-6 ${m.local?.status === "sending" ? "text-[var(--rd-mute)]" : "text-[var(--rd-text)]"}`}>{m.body}</p>
                )}
                {m.local?.status === "failed" ? (
                  <p role="alert" className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-[#B4141A]">
                    <LuCircleAlert className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{m.local.error ?? "Not sent."}</span>
                    <button type="button" onClick={() => onRetry(m)} className="cursor-pointer font-semibold underline underline-offset-2">
                      Retry
                    </button>
                  </p>
                ) : null}
              </div>
              {canAct ? (
                <div className="flex shrink-0 items-start gap-0.5 md:invisible md:group-focus-within:visible md:group-hover:visible">
                  <button type="button" onClick={() => onReply(m)} aria-label="Reply" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-[var(--rd-soft)] hover:text-[var(--rd-ink)]">
                    <LuReply className="h-4 w-4" aria-hidden />
                  </button>
                  {mine || me.staff ? (
                    <button
                      type="button"
                      onClick={() => window.confirm("Remove this message?") && onRemove(m.id)}
                      aria-label="Remove message"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-[var(--rd-soft)] hover:text-[#E31B23]"
                    >
                      <LuTrash2 className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
      <div ref={endRef} />
    </ul>
  );
}

/** Delivery state next to the time of my own message in a direct chat: sending, sent, or read. */
function Ticks({ message, peerReadAt }: { message: ChatMessage; peerReadAt: string | null }) {
  if (message.local?.status === "sending") return <LuClock className="ml-1.5 h-3.5 w-3.5 text-[var(--rd-mute)]" aria-label="Sending" />;
  if (message.local?.status === "failed") return null;
  const read = peerReadAt !== null && new Date(peerReadAt).getTime() >= new Date(message.createdAt).getTime();
  return read ? <LuCheckCheck className="ml-1.5 h-3.5 w-3.5 text-[var(--rd-ink)]" aria-label="Read" /> : <LuCheck className="ml-1.5 h-3.5 w-3.5 text-[var(--rd-mute)]" aria-label="Sent" />;
}

/** Always-visible name search. Typing 2+ letters lists matching people; picking one opens (or creates) the 1-to-1 chat. */
function PeopleSearch({ query, setQuery, onPick }: { query: string; setQuery: (q: string) => void; onPick: (p: ChatPerson) => void }) {
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setSearching(true);
      chatApi
        .people(term)
        .then((r) => !cancelled && setPeople(r))
        .catch(() => !cancelled && setPeople([]))
        .finally(() => !cancelled && setSearching(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [term]);

  return (
    <div className="px-3 pb-1 pt-3">
      <label className="relative block">
        <span className="sr-only">Search people by name</span>
        <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people by name"
          maxLength={60}
          autoComplete="off"
          className="h-10 w-full rounded-lg border border-[var(--rd-line)] bg-white pl-9 pr-9 text-[16px] text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:border-[#E31B23] focus:ring-2 focus:ring-[#E31B23]/15 sm:text-[14px]"
        />
        {query ? (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-[var(--rd-soft)] hover:text-[var(--rd-ink)]">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </label>
      {term !== "" ? (
        <ul className="mt-2" aria-label="People">
          {term.length < 2 ? <li className="px-2 py-2 text-[13px] text-[var(--rd-mute)]">Type at least 2 letters.</li> : null}
          {term.length >= 2
            ? people.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[12px] font-semibold uppercase text-white" aria-hidden>
                      {p.name.charAt(0)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium text-[var(--rd-ink)]">{p.name}</span>
                      {p.role ? <span className="block text-[12px] capitalize text-[var(--rd-mute)]">{p.role.replace(/_/g, " ").toLowerCase()}</span> : null}
                    </span>
                  </button>
                </li>
              ))
            : null}
          {term.length >= 2 && searching ? <li className="px-2 py-2 text-[13px] text-[var(--rd-mute)]">Searching...</li> : null}
          {term.length >= 2 && !searching && people.length === 0 ? <li className="px-2 py-2 text-[13px] text-[var(--rd-mute)]">No one found.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
