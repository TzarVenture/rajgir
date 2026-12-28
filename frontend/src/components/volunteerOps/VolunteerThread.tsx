"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuLock, LuSend } from "react-icons/lu";
import { sendVolunteerMessageAction, staffVolunteerMessageAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Checkbox, Notice, Textarea } from "@/components/ui";
import type { ApiVolunteerMessage } from "@/lib/api";
import { TOPIC_LABEL, when } from "./labels";

/**
 * The thread between one volunteer and the volunteer desk. Every shift, attendance, incident and application change
 * leaves a SYSTEM line, so the thread is also the volunteer's record. Staff can add staff-only notes the volunteer
 * never sees (and nobody is notified about).
 */
export function VolunteerThread({ messages, viewer, volunteerId }: { messages: ApiVolunteerMessage[]; viewer: "volunteer" | "staff"; volunteerId?: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = async () => {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    const res = viewer === "staff" && volunteerId ? await staffVolunteerMessageAction(volunteerId, text, internal) : await sendVolunteerMessageAction(text);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not send the message.");
    setBody("");
    setInternal(false);
    router.refresh();
  };

  return (
    <div className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
      <ol
        ref={listRef}
        aria-label="Messages"
        className="h-[320px] space-y-2 overflow-y-auto bg-surface-soft/70 p-3 sm:h-[350px]"
      >
        {messages.length === 0 ? (
          <li className="flex h-full items-center justify-center text-center text-sm text-charcoal-500">
            No messages yet. Start the conversation below.
          </li>
        ) : null}
        {messages.map((m) => {
          if (m.authorRole === "SYSTEM") {
            return (
              <li key={m.id} className="flex flex-col items-center gap-0.5 py-0.5 text-center">
                <span
                  className={`inline-flex max-w-[95%] items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] ${
                    m.internal ? "border border-[#F3DFA8] bg-surface-warm text-charcoal-800" : "bg-charcoal-100 text-charcoal-700"
                  }`}
                >
                  {m.internal ? <LuLock className="h-3 w-3 shrink-0" aria-label="Staff only" /> : null}
                  <span>{m.body}</span>
                </span>
                <span className="text-[10px] text-charcoal-400">
                  {TOPIC_LABEL[m.topic] ?? m.topic} · {when(m.createdAt)}
                </span>
              </li>
            );
          }
          const mine = (viewer === "volunteer" && m.authorRole === "VOLUNTEER") || (viewer === "staff" && m.authorRole === "STAFF");
          return (
            <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-xl px-3 py-1.5 text-xs shadow-2xs sm:max-w-[70%] sm:text-sm ${
                  m.internal
                    ? "border border-[#F3DFA8] bg-surface-warm text-charcoal-900"
                    : mine
                      ? "rounded-br-sm bg-brand-red text-white"
                      : "rounded-bl-sm border border-charcoal-200 bg-white text-charcoal-900"
                }`}
              >
                <div className={`mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] ${mine && !m.internal ? "text-white/80" : "text-charcoal-500"}`}>
                  <span className={`font-semibold ${mine && !m.internal ? "text-white" : "text-charcoal-800"}`}>
                    {mine ? "You" : (m.authorName ?? (m.authorRole === "STAFF" ? "Volunteer desk" : "Volunteer"))}
                  </span>
                  {m.internal ? (
                    <Badge tone="heritage">
                      <LuLock aria-hidden /> Staff only
                    </Badge>
                  ) : null}
                  {m.topic !== "GENERAL" ? <Badge tone={m.topic === "ANNOUNCEMENT" ? "brand" : "neutral"}>{TOPIC_LABEL[m.topic] ?? m.topic}</Badge> : null}
                  <span>{when(m.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="space-y-1.5 border-t border-charcoal-200 bg-white p-2.5 sm:p-3">
        {error ? (
          <Notice tone="error" title="Message not sent">
            {error}
          </Notice>
        ) : null}

        <label htmlFor="volunteer-message" className="sr-only">
          Your message
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Textarea
              id="volunteer-message"
              rows={1}
              maxLength={2000}
              className="min-h-[42px] resize-none py-2.5"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={viewer === "staff" ? (internal ? "Staff-only note (the volunteer will not see it)..." : "Message the volunteer...") : "Write a message to the volunteer desk..."}
            />
          </div>
          <Button type="button" size="md" icon={LuSend} onClick={send} loading={busy} disabled={busy || !body.trim()} className="shrink-0 whitespace-nowrap sm:self-end">
            {internal ? "Add note" : "Send"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal-500">
          {viewer === "staff" ? (
            <Checkbox checked={internal} onChange={(e) => setInternal(e.target.checked)}>
              Staff-only note (not shown to the volunteer, no notification)
            </Checkbox>
          ) : (
            <span>Press Ctrl+Enter to send · Messages cannot be edited after sending.</span>
          )}
          {body.length > 1500 ? <span className="tabular-nums">{body.length}/2000</span> : null}
        </div>
      </div>
    </div>
  );
}
