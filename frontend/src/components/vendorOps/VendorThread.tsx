"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuActivity, LuLock, LuMessageSquare, LuSend } from "react-icons/lu";
import { sendVendorMessageAction, staffVendorMessageAction } from "@/app/actions/vendorOps";
import { Badge, Button, Checkbox, ChoiceChip, Notice, Textarea } from "@/components/ui";
import type { ApiVendorMessage } from "@/lib/api";
import { useVendorLive } from "./useVendorLive";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

type Tab = "chat" | "updates";
type EventFilter = "ALL" | "STALL" | "PAYMENT" | "DOCS" | "LIMIT";

function matchEventFilter(body: string, filter: EventFilter): boolean {
  if (filter === "ALL") return true;
  const b = body.toLowerCase();
  if (filter === "STALL") return b.includes("stall") || b.includes("moved") || b.includes("unassigned") || b.includes("sold");
  if (filter === "PAYMENT") return b.includes("payment") || b.includes("reminder") || b.includes("expired") || b.includes("refund");
  if (filter === "DOCS") return b.includes("document") || b.includes("fssai") || b.includes("verified");
  if (filter === "LIMIT") return b.includes("limit") || b.includes("appeal");
  return true;
}

/**
 * Live WebSocket-backed Vendor ↔ Expo Desk conversation separated from the filterable
 * Live Updates timeline (approvals, reminders, expiries, payments, stall moves, docs).
 */
export function VendorThread({
  messages,
  viewer,
  vendorId,
}: {
  messages: ApiVendorMessage[];
  viewer: "vendor" | "staff";
  vendorId?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("chat");
  const [eventFilter, setEventFilter] = useState<EventFilter>("ALL");
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // Live updates over the shared /chat WebSocket gateway (no manual refresh needed).
  useVendorLive(() => router.refresh(), vendorId);

  const chatMessages = useMemo(() => messages.filter((m) => m.authorRole !== "SYSTEM"), [messages]);
  const liveUpdates = useMemo(
    () =>
      messages
        .filter((m) => m.authorRole === "SYSTEM")
        .filter((m) => matchEventFilter(m.body, eventFilter))
        .reverse(),
    [messages, eventFilter],
  );
  const totalUpdates = useMemo(() => messages.filter((m) => m.authorRole === "SYSTEM").length, [messages]);

  useEffect(() => {
    if (tab === "chat") end.current?.scrollIntoView({ block: "nearest" });
  }, [chatMessages.length, tab]);

  const send = async () => {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    const res = viewer === "staff" && vendorId ? await staffVendorMessageAction(vendorId, text, internal) : await sendVendorMessageAction(text);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not send the message.");
    setBody("");
    setInternal(false);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 border-b border-charcoal-200">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-semibold transition ${
            tab === "chat" ? "border-brand-red text-brand-red-dark" : "border-transparent text-charcoal-600 hover:text-charcoal-900"
          }`}
        >
          <LuMessageSquare className="h-4 w-4" aria-hidden />
          Messages
          <span className="rounded-full bg-charcoal-100 px-1.5 text-[11px] font-bold tabular-nums text-charcoal-700">{chatMessages.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("updates")}
          className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2 text-sm font-semibold transition ${
            tab === "updates" ? "border-brand-red text-brand-red-dark" : "border-transparent text-charcoal-600 hover:text-charcoal-900"
          }`}
        >
          <LuActivity className="h-4 w-4" aria-hidden />
          Live Updates
          <span className="rounded-full bg-charcoal-100 px-1.5 text-[11px] font-bold tabular-nums text-charcoal-700">{totalUpdates}</span>
        </button>
        <span className="ml-auto inline-flex items-center gap-1.5 px-2 text-[11px] font-medium text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          Live
        </span>
      </div>

      {tab === "chat" ? (
        <>
          <ol aria-label="Messages" className="max-h-[460px] space-y-3 overflow-y-auto rounded-xl border border-charcoal-200 bg-surface-soft p-3 sm:p-4">
            {chatMessages.length === 0 ? (
              <li className="py-6 text-center text-sm text-charcoal-500">No messages yet. Start the conversation below.</li>
            ) : null}
            {chatMessages.map((m) => {
              const mine = (viewer === "vendor" && m.authorRole === "VENDOR") || (viewer === "staff" && m.authorRole === "STAFF");
              return (
                <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-xl border px-3 py-2 text-sm shadow-sm ${
                      m.internal ? "border-[#F3DFA8] bg-surface-warm" : mine ? "border-brand-red/20 bg-white" : "border-charcoal-200 bg-white"
                    }`}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-charcoal-500">
                      <span className="font-semibold text-charcoal-800">{m.authorName ?? (m.authorRole === "STAFF" ? "Expo desk" : "Vendor")}</span>
                      {m.internal ? (
                        <Badge tone="heritage">
                          <LuLock aria-hidden /> Staff only
                        </Badge>
                      ) : null}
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
            <label htmlFor="vendor-message" className="sr-only">
              Your message
            </label>
            <Textarea
              id="vendor-message"
              rows={3}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={viewer === "staff" ? (internal ? "Staff-only note (the vendor will not see it)..." : "Message the vendor...") : "Message the expo desk..."}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              {viewer === "staff" ? (
                <Checkbox checked={internal} onChange={(e) => setInternal(e.target.checked)}>
                  Staff-only note (not shown to the vendor, no notification)
                </Checkbox>
              ) : (
                <span className="text-xs text-charcoal-500">Updates arrive live — no refresh needed.</span>
              )}
              <Button type="button" icon={LuSend} onClick={send} loading={busy} disabled={busy || !body.trim()}>
                {internal ? "Add note" : "Send"}
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter live updates">
            {(["ALL", "STALL", "PAYMENT", "DOCS", "LIMIT"] as const).map((f) => (
              <ChoiceChip key={f} selected={eventFilter === f} onClick={() => setEventFilter(f)}>
                {f === "ALL" ? "All" : f === "STALL" ? "Stalls" : f === "PAYMENT" ? "Payments & Deadlines" : f === "DOCS" ? "Documents" : "Stall Limits"}
              </ChoiceChip>
            ))}
          </div>
          {liveUpdates.length === 0 ? (
            <p className="rounded-xl border border-dashed border-charcoal-300 p-6 text-center text-sm text-charcoal-500">
              No updates match this filter yet.
            </p>
          ) : (
            <ol className="max-h-[460px] space-y-2 overflow-y-auto rounded-xl border border-charcoal-200 bg-surface-soft p-3 sm:p-4">
              {liveUpdates.map((m) => (
                <li key={m.id} className="rounded-lg border border-charcoal-200 bg-white px-3 py-2.5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-charcoal-900">
                      {m.internal ? <LuLock className="mr-1 inline h-3 w-3 text-charcoal-500" aria-label="Staff only" /> : null}
                      {m.body}
                    </p>
                    <span className="shrink-0 text-[11px] text-charcoal-500">{when(m.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
