"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiNotificationFeed } from "@/lib/api";
import { authContext } from "@/lib/auth/session";

export async function fetchMyNotificationsAction(category?: string, limit = 30): Promise<ApiNotificationFeed> {
  const ctx = await authContext();
  if (!ctx) return { items: [], unreadCount: 0 };
  const res = await api.notifications.mine(ctx, category, limit);
  if (!res.success || !res.data) return { items: [], unreadCount: 0 };
  return res.data;
}

export async function markNotificationReadAction(id: string): Promise<{ ok: boolean }> {
  const ctx = await authContext();
  if (!ctx) return { ok: false };
  const res = await api.notifications.markRead(id, ctx);
  if (!res.success) return { ok: false };
  revalidatePath("/dashboard/notifications");
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<{ ok: boolean }> {
  const ctx = await authContext();
  if (!ctx) return { ok: false };
  const res = await api.notifications.markAllRead(ctx);
  if (!res.success) return { ok: false };
  revalidatePath("/dashboard/notifications");
  return { ok: true };
}

export async function markAdminFeedReadAllAction(): Promise<{ ok: boolean }> {
  const ctx = await authContext();
  if (!ctx) return { ok: false };
  const res = await api.admin.markAdminFeedReadAll(ctx);
  if (!res.success) return { ok: false };
  revalidatePath("/admin/notifications");
  return { ok: true };
}
