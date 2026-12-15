"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft, LuBan, LuInfo, LuCheck, LuCheckCheck, LuCircleAlert, LuClock, LuEraser, LuEllipsisVertical, LuFlag, LuHash, LuLock, LuReply, LuSearch, LuTrash2, LuUsers, LuVolume2, LuVolumeX, LuX } from "react-icons/lu";
import { chatApi } from "@/lib/chat/client";
import type { ChatChannel, ChatMe, ChatMessage, ChatPerson } from "@/lib/chat/types";
import Composer from "./Composer";
import ReplyQuote from "./ReplyQuote";
import BlockedDialog from "./BlockedDialog";
import { Avatar } from "@/components/profile/Avatar";
import ConfirmDialog from "./ConfirmDialog";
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
/** Time for today's messages, otherwise the short date (conversation list). */
function listTime(iso: string): string {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? time(iso) : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });

/** Sets a chat's list preview to this message and moves the chat to the top. */
function withLatest(list: ChatChannel[], m: ChatMessage, mine: boolean): ChatChannel[] {
  const hit = list.find((c) => c.id === m.channelId);
  if (!hit) return list;
  const updated = { ...hit, lastMessage: { body: m.body, at: m.createdAt, mine } };
  return [updated, ...list.filter((c) => c.id !== m.channelId)];
}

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
  // Community chats: the member being reported (a direct chat always reports the other person).
  const [reportTarget, setReportTarget] = useState<{ id: string; name: string } | null>(null);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; confirmLabel: string; danger?: boolean; run: () => void } | null>(null);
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
      setDirects((l) => withLatest(l, m, m.sender?.id === me.id));
      setChannels((l) => withLatest(l, m, m.sender?.id === me.id));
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
    // Taken out of a community while looking at its chat: leave that screen (the lists refresh on their own).
    onRemoved: (channelId) => {
      if (activeRef.current === channelId) {
        activeRef.current = null; // so the refresh below does not try to reload the chat that is gone
        setActiveId(null);
      }
      void refreshLists();
    },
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

  // /chat?c=<channel id> (the "Open group chat" button on the Community page) opens that conversation once the lists are in.
  const deepLink = useRef<string | null>(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("c"));
  useEffect(() => {
    const wanted = deepLink.current;
    if (wanted && all.some((c) => c.id === wanted)) {
      deepLink.current = null;
      open(wanted);
    }
  }, [all]);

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
        sender: { id: me.id, name: me.name, staff: me.staff, avatarUrl: me.avatarUrl },
        replyTo: quoted ? { id: quoted.id, body: quoted.body, deleted: quoted.deleted, sender: quoted.sender ? { id: quoted.sender.id, name: quoted.sender.name } : null } : null,
        local: { status: "sending" },
      };
      pendingRef.current.set(localId, { channelId, body, replyTo: quoted });
      setDirects((l) => withLatest(l, optimistic, true));
      setChannels((l) => withLatest(l, optimistic, true));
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
    [me.id, me.name, me.staff, me.avatarUrl, socketSend],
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
    <div className="rd flex h-full flex-col overflow-hidden border-[var(--rd-line)] bg-white sm:rounded-xl sm:border">
      {socket.state !== "online" ? (
        <p role="status" className="shrink-0 bg-[#FFF7E0] px-4 py-1.5 text-[13px] text-[#7A5B00]">
          {socket.state === "connecting" ? "Connecting..." : "You are offline. Reconnecting... Messages that fail show a Retry button."}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 md:grid md:grid-cols-[340px_1fr]">
      {/* Conversation list */}
      <aside aria-label="Conversations" className={`${listOpen ? "block" : "hidden"} h-full overflow-y-auto border-[var(--rd-line)] bg-[var(--rd-soft)] md:block md:border-r`}>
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
                <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--rd-mute)]">Communities</p>
                <ul className="px-2">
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
            <div className="px-4 pb-4">
              <button type="button" onClick={() => setBlockedOpen(true)} className="flex h-10 cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--rd-text)] underline-offset-2 hover:underline">
                <LuBan className="h-4 w-4" aria-hidden /> Blocked people
              </button>
            </div>
          </>
        ) : null}
      </aside>

      {/* Conversation */}
      <section aria-label="Conversation" className={`${listOpen ? "hidden" : "flex"} h-full min-h-0 min-w-0 flex-col md:flex`}>
        {active ? (
          <>
            <header className="relative flex shrink-0 items-center gap-3 border-b border-[var(--rd-line)] px-4 py-3">
              <button type="button" onClick={() => setListOpen(true)} aria-label="Back to conversations" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)] md:hidden">
                <LuArrowLeft className="h-4 w-4" aria-hidden />
              </button>
              {active.kind === "DIRECT" ? (
                <Avatar name={active.name} src={active.peer?.avatarUrl} letters={1} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[13px] font-semibold uppercase text-white">
                  {peerOnline ? <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#12B76A]" /> : null}
                </Avatar>
              ) : active.kind === "COMMUNITY" ? (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-accent)] text-white" aria-hidden>
                  <LuUsers className="h-4 w-4" />
                </span>
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[var(--rd-ink)]">{active.kind === "DIRECT" || active.kind === "COMMUNITY" ? active.name : `# ${active.name}`}</p>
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
                ) : active.kind === "COMMUNITY" ? (
                  <p className="truncate text-[13px] text-[var(--rd-mute)]">
                    {active.memberCount ?? 0} {active.memberCount === 1 ? "member" : "members"} ·{" "}
                    {active.communityId ? (
                      // Like tapping a group header: the community info lives on its own page, not in the chat.
                      <Link href={`/community/${active.communityId}`} className="font-medium text-[var(--rd-accent)] hover:underline">
                        Community info
                      </Link>
                    ) : (
                      "Group chat"
                    )}
                  </p>
                ) : active.description ? (
                  <p className="truncate text-[13px] text-[var(--rd-mute)]">{active.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Conversation options"
                aria-expanded={menuOpen}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]"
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
                    {active.kind === "COMMUNITY" && active.communityId ? (
                      <li role="none">
                        <Link href={`/community/${active.communityId}`} role="menuitem" onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]">
                          <LuInfo className="h-4 w-4" aria-hidden />
                          Community info
                        </Link>
                      </li>
                    ) : null}
                    {active.kind === "DIRECT" && active.peer ? (
                      <>
                        <MenuItem
                          icon={<LuEraser className="h-4 w-4" aria-hidden />}
                          label="Clear chat"
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirm({
                              title: "Clear this chat?",
                              message: "The messages disappear for you only. The other person keeps them.",
                              confirmLabel: "Clear chat",
                              run: async () => {
                                try {
                                  await chatApi.clear(active.id);
                                  setThreads((t) => ({ ...t, [active.id]: { messages: [], hasMore: false, loaded: true } }));
                                  setReplyTo(null);
                                } catch (e) {
                                  setLoadError((e as Error).message);
                                }
                              },
                            });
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
                          onClick={() => {
                            setMenuOpen(false);
                            const peer = active.peer;
                            if (!peer) return;
                            setConfirm({
                              title: `Block ${peer.name}?`,
                              message: "They will not be able to message you.",
                              confirmLabel: "Block",
                              danger: true,
                              run: async () => {
                                try {
                                  await chatApi.block(peer.id);
                                  setLoadError(null);
                                  setActiveId(null);
                                  setListOpen(true);
                                  void refreshLists();
                                } catch (e) {
                                  setLoadError((e as Error).message);
                                }
                              },
                            });
                          }}
                        />
                      </>
                    ) : null}
                  </ul>
                </>
              ) : null}
            </header>

            {loadError ? (
              <p role="alert" className="bg-[#FDECEC] px-4 py-1.5 text-[13px] text-[#B4141A]">
                {loadError}
              </p>
            ) : null}

            <MessageList
              key={`messages-${active.id}`}
              me={me}
              thread={thread}
              direct={active.kind === "DIRECT"}
              canModerate={active.kind === "COMMUNITY" && active.canModerate === true}
              onReport={active.kind === "COMMUNITY" ? (m) => m.sender && setReportTarget({ id: m.sender.id, name: m.sender.name }) : undefined}
              peerReadAt={active.peerReadAt}
              highlightId={highlightId}
              onLoadOlder={() => thread.messages[0] && void loadThread(active.id, thread.messages[0].id)}
              onReply={(m) => setReplyTo(m)}
              onJump={jumpTo}
              onRetry={retry}
              onRemove={(id) =>
                setConfirm({
                  title: "Remove this message?",
                  message: active.kind === "DIRECT" ? "It will show as removed for both of you." : "It will show as removed for everyone in this chat.",
                  confirmLabel: "Remove",
                  danger: true,
                  run: async () => {
                    try {
                      await chatApi.remove(id);
                    } catch (e) {
                      setLoadError((e as Error).message);
                    }
                  },
                })
              }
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
                <LuLock className="h-4 w-4" aria-hidden />{" "}
                {active.kind === "COMMUNITY" && active.frozen
                  ? "This community has been frozen by the organisers. The chat is read-only."
                  : active.kind === "COMMUNITY" && active.adminsOnly
                    ? "Only admins can send messages in this community."
                    : "Only the organisers can post here."}
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 p-8 text-center text-[14px] text-[var(--rd-mute)]">
            {loadError ?? "Select a conversation, or search for a person by name to start one."}
          </div>
        )}
      </section>
      </div>

      {reportOpen && active?.peer ? <ReportDialog channelId={active.id} personName={active.peer.name} onClose={() => setReportOpen(false)} /> : null}
      {reportTarget && active?.kind === "COMMUNITY" ? (
        <ReportDialog channelId={active.id} personName={reportTarget.name} reportedUserId={reportTarget.id} onClose={() => setReportTarget(null)} />
      ) : null}
      {blockedOpen ? <BlockedDialog onClose={() => setBlockedOpen(false)} /> : null}
      {confirm ? (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            run();
          }}
        />
      ) : null}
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
        className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[14px] transition-colors ${active ? "bg-white font-semibold text-[var(--rd-ink)] shadow-[0_1px_2px_rgba(22,22,26,.06)]" : "text-[var(--rd-text)] hover:bg-white"}`}
      >
        {channel.kind === "DIRECT" ? (
          <Avatar name={channel.name} src={channel.peer?.avatarUrl} letters={1} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[13px] font-semibold uppercase text-white">
            {online ? <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--rd-soft)] bg-[#12B76A]" /> : null}
          </Avatar>
        ) : channel.kind === "COMMUNITY" ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-accent)] text-white" aria-hidden>
            <LuUsers className="h-4 w-4" />
          </span>
        ) : channel.kind === "ROLE" ? (
          <LuLock className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
        ) : (
          <LuHash className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate">{channel.name}</span>
            {channel.lastMessage ? <span className="shrink-0 text-[11px] font-normal text-[var(--rd-mute)]">{listTime(channel.lastMessage.at)}</span> : null}
          </span>
          {typing ? (
            <span className="block text-[12px] font-medium text-[#E31B23]">typing...</span>
          ) : channel.lastMessage ? (
            <span className={`block truncate text-[13px] ${channel.unread > 0 ? "font-medium text-[var(--rd-ink)]" : "font-normal text-[var(--rd-mute)]"}`}>
              {channel.lastMessage.mine ? "You: " : ""}
              {channel.lastMessage.body ?? "Message removed"}
            </span>
          ) : null}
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
  /** Community owner: may remove anyone's message. */
  canModerate?: boolean;
  /** Community chats: report the sender of a message. */
  onReport?: (m: ChatMessage) => void;
  peerReadAt: string | null;
  highlightId: string | null;
  onLoadOlder: () => void;
  onReply: (m: ChatMessage) => void;
  onJump: (id: string) => void;
  onRetry: (m: ChatMessage) => void;
  onRemove: (id: string) => void;
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(new Date()) - startOf(d)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

function MessageList({ me, thread, direct, canModerate = false, onReport, peerReadAt, highlightId, onLoadOlder, onReply, onJump, onRetry, onRemove }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  const restore = useRef<number | null>(null); // scrollHeight before older messages were added
  const count = thread.messages.length;
  const lastId = thread.messages[count - 1]?.id;
  const firstId = thread.messages[0]?.id;

  useEffect(() => {
    if (stick.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId, count]);

  // After "Load earlier messages", keep the reader where they were instead of jumping.
  useEffect(() => {
    const el = listRef.current;
    if (el && restore.current !== null) {
      el.scrollTop += el.scrollHeight - restore.current;
      restore.current = null;
    }
  }, [firstId]);

  return (
    <ul
      ref={listRef}
      aria-relevant="additions"
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
    >
      <div className="w-full space-y-0.5">
        {thread.hasMore ? (
          <li className="pb-2 text-center">
            <button
              type="button"
              onClick={() => {
                restore.current = listRef.current?.scrollHeight ?? null;
                onLoadOlder();
              }}
              className="cursor-pointer text-[13px] font-medium text-[var(--rd-text)] underline-offset-2 hover:underline"
            >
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
          // Messages from the same person within 5 minutes form one group: name and gap only on the first.
          const firstOfGroup = newDay || !prev || prev.sender?.id !== m.sender?.id || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60 * 1000;
          return (
            <li key={m.id} id={`msg-${m.id}`} className={`rounded-lg transition-colors duration-500 ${firstOfGroup && i > 0 && !newDay ? "pt-3" : ""} ${highlightId === m.id ? "bg-[#FFF3C4]" : ""}`}>
              {newDay ? <p className="my-3 text-center text-[12px] font-medium text-[var(--rd-mute)]">{dayLabel(m.createdAt)}</p> : null}
              <div className={`group flex items-end gap-1.5 ${mine ? "flex-row-reverse" : ""}`}>
                {!direct && !mine ? (
                  firstOfGroup ? (
                    <Avatar name={name} src={m.sender?.avatarUrl} letters={1} className="flex h-7 w-7 shrink-0 items-center justify-center self-start rounded-full bg-[var(--rd-ink)] text-[11px] font-semibold uppercase text-white" />
                  ) : (
                    <span className="h-7 w-7 shrink-0" aria-hidden />
                  )
                ) : null}
                <div className={`flex min-w-0 max-w-[85%] flex-col sm:max-w-[70%] ${mine ? "items-end" : "items-start"}`}>
                  {!direct && !mine && firstOfGroup ? (
                    <p className="mb-0.5 flex items-center text-[12px]">
                      <span className="font-semibold text-[var(--rd-ink)]">{name}</span>
                      {m.sender?.staff ? <span className="ml-1.5 rounded bg-[#FDECEC] px-1.5 py-px text-[11px] font-semibold text-[#E31B23]">Organiser</span> : null}
                    </p>
                  ) : null}
                  <div
                    className={`min-w-0 max-w-full rounded-2xl px-3 py-1.5 ${
                      m.deleted ? "border border-dashed border-[var(--rd-line)] bg-white" : mine ? "bg-[var(--rd-ink)] text-white" : "border border-[var(--rd-line)] bg-white"
                    } ${m.local?.status === "sending" ? "opacity-70" : ""}`}
                  >
                    {m.replyTo ? <ReplyQuote reply={m.replyTo} senderLabel={m.replyTo.sender?.id === me.id ? "You" : (m.replyTo.sender?.name ?? "Former member")} onDark={mine && !m.deleted} onJump={() => onJump(m.replyTo!.id)} /> : null}
                    <div className="flex flex-wrap items-end justify-end gap-x-3">
                      {m.deleted ? (
                        <p className="text-[14px] italic text-[var(--rd-mute)]">Message removed</p>
                      ) : (
                        <p className={`min-w-0 whitespace-pre-wrap break-words text-[14px] leading-6 ${mine ? "text-white" : "text-[var(--rd-ink)]"}`}>{m.body}</p>
                      )}
                      <span className={`ml-auto flex shrink-0 items-center text-[11px] leading-6 ${mine && !m.deleted ? "text-white/70" : "text-[var(--rd-mute)]"}`}>
                        {time(m.createdAt)}
                        {mine && direct && !m.deleted ? <Ticks message={m} peerReadAt={peerReadAt} onDark /> : null}
                      </span>
                    </div>
                  </div>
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
                  // Hover-only on devices with a mouse; always visible on touch screens.
                  <div className="flex shrink-0 items-center gap-0.5 pb-1 [@media(hover:hover)]:invisible [@media(hover:hover)]:group-focus-within:visible [@media(hover:hover)]:group-hover:visible">
                    <button type="button" onClick={() => onReply(m)} aria-label="Reply" className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-white hover:text-[var(--rd-ink)]">
                      <LuReply className="h-4 w-4" aria-hidden />
                    </button>
                    {!mine && onReport && m.sender ? (
                      <button type="button" onClick={() => onReport(m)} aria-label={`Report ${name}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-white hover:text-[#E31B23]">
                        <LuFlag className="h-4 w-4" aria-hidden />
                      </button>
                    ) : null}
                    {mine || me.staff || canModerate ? (
                      <button type="button" onClick={() => onRemove(m.id)} aria-label="Remove message" className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[var(--rd-mute)] hover:bg-white hover:text-[#E31B23]">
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
      </div>
    </ul>
  );
}

/** Delivery state next to the time of my own message in a direct chat: sending, sent, or read. */
function Ticks({ message, peerReadAt, onDark }: { message: ChatMessage; peerReadAt: string | null; onDark?: boolean }) {
  const mute = onDark ? "text-white/70" : "text-[var(--rd-mute)]";
  if (message.local?.status === "sending") return <LuClock className={`ml-1 h-3.5 w-3.5 ${mute}`} aria-label="Sending" />;
  if (message.local?.status === "failed") return null;
  const read = peerReadAt !== null && new Date(peerReadAt).getTime() >= new Date(message.createdAt).getTime();
  return read ? <LuCheckCheck className={`ml-1 h-3.5 w-3.5 ${onDark ? "text-white" : "text-[var(--rd-ink)]"}`} aria-label="Read" /> : <LuCheck className={`ml-1 h-3.5 w-3.5 ${mute}`} aria-label="Sent" />;
}

/** Always-visible name search. Typing 2+ letters lists matching people; picking one opens (or creates) the 1-to-1 chat. */
function PeopleSearch({ query, setQuery, onPick }: { query: string; setQuery: (q: string) => void; onPick: (p: ChatPerson) => void }) {
  // The result is tagged with the term it answers, so older results never show under a newer term.
  const [result, setResult] = useState<{ term: string; people: ChatPerson[]; failed: boolean } | null>(null);
  const term = query.trim();
  const current = result?.term === term ? result : null;
  const searching = term.length >= 2 && current === null;
  const people = current?.people ?? [];

  useEffect(() => {
    if (term.length < 2) return;
    let cancelled = false;
    const t = setTimeout(() => {
      chatApi
        .people(term)
        .then((r) => !cancelled && setResult({ term, people: r, failed: false }))
        .catch(() => !cancelled && setResult({ term, people: [], failed: true }));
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
          className="h-10 w-full rounded-lg border border-[var(--rd-line)] bg-white pl-9 pr-9 text-[16px] text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15 sm:text-[14px]"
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
                    <Avatar name={p.name} src={p.avatarUrl} letters={1} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[12px] font-semibold uppercase text-white" />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium text-[var(--rd-ink)]">{p.name}</span>
                      {p.role ? <span className="block text-[12px] capitalize text-[var(--rd-mute)]">{p.role.replace(/_/g, " ").toLowerCase()}</span> : null}
                    </span>
                  </button>
                </li>
              ))
            : null}
          {term.length >= 2 && searching ? <li className="px-2 py-2 text-[13px] text-[var(--rd-mute)]">Searching...</li> : null}
          {term.length >= 2 && current?.failed ? (
            <li role="alert" className="px-2 py-2 text-[13px] text-[#B4141A]">
              Search failed. Check your connection and try again.
            </li>
          ) : null}
          {term.length >= 2 && current && !current.failed && people.length === 0 ? <li className="px-2 py-2 text-[13px] text-[var(--rd-mute)]">No one found.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
