import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatReportsView } from "@/components/admin/ChatReportsView";
import { api, type ApiChatReportStatus } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Chat Reports | Admin | Rajgir Marathon" };

const STATUSES: ApiChatReportStatus[] = ["PENDING", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];

/**
 * Reported chats for moderators. The staff-only check is in admin/layout.tsx and enforced again by the API
 * (ORGANIZER and SUPER_ADMIN only), so this page only loads the list the filter asks for.
 */
export default async function ChatReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requireUser("/admin/chat-reports");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const { status, page } = await searchParams;
  const filter = STATUSES.find((s) => s === status);
  const pageNumber = Math.max(Number.parseInt(page ?? "1", 10) || 1, 1);
  const res = await api.admin.chatReports({ status: filter, page: pageNumber }, ctx);

  return <ChatReportsView data={res.success ? res.data ?? null : null} error={res.success ? null : (res.error ?? "Could not load reports.")} status={filter ?? null} />;
}
