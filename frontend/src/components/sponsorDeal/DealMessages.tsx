"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuLock, LuSend } from "react-icons/lu";
import { sendSponsorMessageAction, staffSponsorMessageAction } from "@/app/actions/sponsorDeals";
import { Badge, Button, Checkbox, Notice, Textarea } from "@/components/ui";
import type { ApiSponsorMessage } from "@/lib/api";
import { TOPIC_LABEL, when } from "./labels";
import { useSponsorLive } from "./useSponsorLive";

/**
 * The conversation between a sponsor and the organisers, with a SYSTEM line for every decision, payment and change.
 * Messages are never edited or deleted, so the thread is also the record of what was agreed. Staff can add
 * staff-only notes the sponsor never sees.
 */
export function DealMessages({ messages, viewer, sponsorId }: { messages: ApiSponsorMessage[]; viewer: "sponsor" | "staff"; sponsorId?: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useSponsorLive(() => router.refresh());

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const send = async () => {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    const res = viewer === "staff" && sponsorId ? await staffSponsorMessageAction(sponsorId, text, internal) : await sendSponsorMessageAction(text);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not send the message.");
    setBody("");
    setInternal(false);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <ol aria-label="Messages" className="max-h-[520px] space-y-3 overflow-y-auto rounded-xl border border-charcoal-200 bg-surface-soft p-3 sm:p-4">
        {messages.length === 0 ? <li className="py-6 text-center text-sm text-charcoal-500">No messages yet. Start the conversation below.</li> : null}
        {messages.map((m) => {
          if (m.authorType === "SYSTEM") {
            return (
              <li key={m.id} className="flex flex-col items-center gap-1 py-1 text-center">
                <span className="rounded-full bg-charcoal-100 px-3 py-1 text-xs text-charcoal-700">{m.body}</span>
                <span className="text-[11px] text-charcoal-500">
                  {TOPIC_LABEL[m.topic] ?? m.topic} · {when(m.createdAt)}
                </span>
              </li>
            );
          }
          const mine = (viewer === "sponsor" && m.authorType === "SPONSOR") || (viewer === "staff" && m.authorType === "STAFF");
          return (
            <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-xl border px-3 py-2 text-sm shadow-sm ${
                  m.internal ? "border-[#F3DFA8] bg-surface-warm" : mine ? "border-brand-red/20 bg-white" : "border-charcoal-200 bg-white"
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-charcoal-500">
                  <span className="font-semibold text-charcoal-800">{m.authorName}</span>
                  {m.internal ? (
                    <Badge tone="heritage">
                      <LuLock aria-hidden /> Staff only
                    </Badge>
                  ) : null}
                  {m.topic !== "GENERAL" ? <Badge tone="neutral">{TOPIC_LABEL[m.topic] ?? m.topic}</Badge> : null}
                  <span>{when(m.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words text-charcoal-900">{m.body}</p>
              </div>
            </li>
          );
        })}
        <div ref={end} />
      </ol>

      {error ? (
        <Notice tone="error" title="Message not sent">
          {error}
        </Notice>
      ) : null}

      <div className="space-y-2">
        <label htmlFor="deal-message" className="sr-only">
          Your message
        </label>
        <Textarea
          id="deal-message"
          rows={3}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={viewer === "staff" ? (internal ? "Staff-only note (the sponsor will not see it)..." : "Message the sponsor...") : "Message the organisers..."}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {viewer === "staff" ? (
            <Checkbox checked={internal} onChange={(e) => setInternal(e.target.checked)}>
              Staff-only note (not shown to the sponsor, no notification)
            </Checkbox>
          ) : (
            <span className="text-xs text-charcoal-500">The organisers are notified. Messages cannot be edited after sending.</span>
          )}
          <Button type="button" icon={LuSend} onClick={send} loading={busy} disabled={busy || !body.trim()}>
            {internal ? "Add note" : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}
