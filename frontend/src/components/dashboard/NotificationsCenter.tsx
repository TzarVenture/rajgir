"use client";

import { useState } from "react";
import Link from "next/link";
import { LuBell, LuBellOff, LuCheckCheck } from "react-icons/lu";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/notifications";
import { resolveNotificationHref } from "@/components/dashboard/notificationHref";
import type { ApiNotification } from "@/lib/api";
import { Badge, Button, Card } from "@/components/ui";

const CATEGORIES = [
  { key: "ALL", label: "All" },
  { key: "RACE", label: "Race" },
  { key: "PAYMENT", label: "Payments" },
  { key: "CHAT", label: "Chat" },
  { key: "APPROVAL", label: "Approvals" },
  { key: "SYSTEM", label: "System" },
] as const;

export function NotificationsCenter({
  initialItems,
  initialUnreadCount,
  role,
}: {
  initialItems: ApiNotification[];
  initialUnreadCount: number;
  role?: string | null;
}) {
  const [items, setItems] = useState<ApiNotification[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [filter, setFilter] = useState<string>("ALL");
  const [busy, setBusy] = useState(false);

  const visible = items.filter((n) => filter === "ALL" || n.category.toUpperCase() === filter);

  const handleMarkAll = async () => {
    if (busy || unreadCount === 0) return;
    setBusy(true);
    const res = await markAllNotificationsReadAction();
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
    setBusy(false);
  };

  const handleMarkOne = async (item: ApiNotification) => {
    if (item.isRead) return;
    setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    await markNotificationReadAction(item.id);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === c.key
                  ? "bg-brand-red text-white"
                  : "border border-charcoal-200 bg-white text-charcoal-700 hover:bg-charcoal-100"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={LuCheckCheck}
          disabled={busy || unreadCount === 0}
          onClick={handleMarkAll}
        >
          {unreadCount > 0 ? `Mark all read (${unreadCount})` : "All caught up"}
        </Button>
      </div>

      {visible.length === 0 ? (
        <Card className="flex flex-col items-center py-12 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-charcoal-100 text-charcoal-500">
            <LuBellOff className="h-6 w-6" aria-hidden />
          </span>
          <p className="text-base font-bold text-charcoal-900">No notifications here</p>
          <p className="mt-1 max-w-md text-xs text-charcoal-500">
            When you register for a race, complete a payment, receive a message, or get an approval update, it will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => {
            const targetHref = resolveNotificationHref(n, role);
            return (
              <Card
                key={n.id}
                className={`flex flex-col gap-2 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  n.isRead ? "bg-white" : "border-brand-red/30 bg-brand-red/[0.03]"
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={n.isRead ? "neutral" : "brand"}>{n.category}</Badge>
                    {!n.isRead ? <span className="h-2 w-2 rounded-full bg-brand-red" aria-label="Unread" /> : null}
                    <span className="text-xs text-charcoal-400">
                      {new Date(n.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-charcoal-900">{n.title}</p>
                  <p className="text-xs text-charcoal-600">{n.message}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {targetHref ? (
                    <Link
                      href={targetHref}
                      onClick={() => void handleMarkOne(n)}
                      className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                    >
                      <LuBell className="h-3.5 w-3.5 text-brand-red" aria-hidden />
                      <span>Open</span>
                    </Link>
                  ) : !n.isRead ? (
                    <Button type="button" size="sm" variant="secondary" onClick={() => void handleMarkOne(n)}>
                      Mark read
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
