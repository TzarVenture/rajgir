"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LuBell, LuBellOff } from "react-icons/lu";
import {
  fetchMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/actions/notifications";
import type { ApiNotification } from "@/lib/api";
import { resolveNotificationHref } from "@/components/dashboard/notificationHref";
import { useDismiss } from "./useDismiss";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";

const TABS = ["All", "Race", "Payments", "System"] as const;

function matchesTab(category: string, tab: (typeof TABS)[number]): boolean {
  const c = category.toUpperCase();
  if (tab === "All") return true;
  if (tab === "Race") return c === "RACE";
  if (tab === "Payments") return c === "PAYMENT";
  return c === "SYSTEM" || c === "CHAT" || c === "APPROVAL";
}

function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/**
 * Live notification dropdown wired to /notifications/me.
 * Shows unread count badge, category tabs, and links to the dedicated notifications page.
 */
export function NotificationBell({
  role,
  align = "right",
  onDark = false,
  portal = false,
}: {
  role?: string | null;
  align?: "left" | "right";
  /** Light icon for dark bars (the top utility row). */
  onDark?: boolean;
  /** Portal topbar styling: custom icon set and the portal icon button. */
  portal?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>("All");
  const [items, setItems] = useState<ApiNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  const loadNotifications = useCallback(async () => {
    if (!role) return;
    const feed = await fetchMyNotificationsAction("ALL", 30);
    setItems(feed.items);
    setUnreadCount(feed.unreadCount);
  }, [role]);

  // Refresh every minute while the tab is visible, and as soon as the person comes back to it,
  // so broadcasts and replies show up without a page reload.
  useEffect(() => {
    void loadNotifications();
    if (!role) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void loadNotifications();
    };
    const timer = window.setInterval(refreshIfVisible, 60_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [loadNotifications, role]);

  useEffect(() => {
    if (open) void loadNotifications();
  }, [open, loadNotifications]);

  const all = role === "SUPER_ADMIN" ? "/admin/notifications" : "/dashboard/notifications";
  const visible = items.filter((i) => matchesTab(i.category, tab));

  const handleMarkAllRead = async () => {
    if (busy || unreadCount === 0) return;
    setBusy(true);
    const res = await markAllNotificationsReadAction();
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
    setBusy(false);
  };

  const handleItemClick = (item: ApiNotification) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      void markNotificationReadAction(item.id);
    }
    close();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={
          portal
            ? "pt-iconbtn"
            : `relative flex h-10 w-10 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red ${
                onDark ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-charcoal-600 hover:bg-charcoal-100 hover:text-charcoal-900"
              }`
        }
      >
        {portal ? <PortalIcon name="bell" size={20} /> : <LuBell className="h-5 w-5" aria-hidden />}
        {unreadCount > 0 ? (
          <span
            className={`absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-brand-red ring-2 ${onDark ? "ring-[#212121]" : "ring-white"}`}
            aria-hidden
          />
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className={`absolute top-full z-[60] mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-feature border border-charcoal-200 bg-white shadow-[0_12px_32px_rgba(17,24,39,0.16)] ${align === "right" ? "right-0" : "left-0"}`}
        >
          <div className="flex items-center justify-between border-b border-charcoal-100 px-4 py-3">
            <p className="text-sm font-bold text-charcoal-900">
              Notifications {unreadCount > 0 ? <span className="ml-1 text-xs font-semibold text-brand-red">({unreadCount})</span> : null}
            </p>
            <button
              type="button"
              disabled={busy || unreadCount === 0}
              onClick={handleMarkAllRead}
              className={`text-xs font-semibold ${unreadCount > 0 ? "text-brand-red hover:underline" : "text-charcoal-400"}`}
              title={unreadCount > 0 ? "Mark all as read" : "Nothing to mark yet"}
            >
              Mark all read
            </button>
          </div>
          <div className="flex gap-1 border-b border-charcoal-100 px-3 py-2" role="tablist">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === t ? "bg-brand-red-light text-brand-red-dark" : "text-charcoal-600 hover:bg-charcoal-100"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="max-h-72 overflow-y-auto">
            {visible.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-8 text-center">
                <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-charcoal-100 text-charcoal-500">
                  <LuBellOff className="h-5 w-5" aria-hidden />
                </span>
                <p className="text-sm font-semibold text-charcoal-900">You are all caught up</p>
                <p className="mt-1 text-xs text-charcoal-500">Race updates, payment receipts, messages and approvals will appear here.</p>
              </div>
            ) : (
              visible.map((n) => (
                <Link
                  key={n.id}
                  href={resolveNotificationHref(n, role) || all}
                  onClick={() => handleItemClick(n)}
                  className={`block border-b border-charcoal-100 px-4 py-3 text-sm transition-colors hover:bg-charcoal-50 ${
                    n.isRead ? "bg-white" : "bg-brand-red/[0.04]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`block text-xs font-bold ${n.isRead ? "text-charcoal-800" : "text-charcoal-900"}`}>{n.title}</span>
                    {!n.isRead ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-red" aria-hidden /> : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-charcoal-600">{n.message}</p>
                  <span className="mt-1 block text-[11px] text-charcoal-400">{relativeTime(n.createdAt)}</span>
                </Link>
              ))
            )}
          </div>
          <Link href={all} onClick={close} className="block border-t border-charcoal-100 px-4 py-3 text-center text-xs font-bold text-brand-red hover:bg-charcoal-50">
            View all notifications
          </Link>
        </div>
      ) : null}
    </div>
  );
}
