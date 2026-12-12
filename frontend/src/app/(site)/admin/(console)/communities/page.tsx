import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CommunitiesAdminView } from "@/components/admin/CommunitiesAdminView";
import { api, type ApiAdminCommunityFilter } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Communities | Admin | Rajgir Marathon" };

const FILTERS: ApiAdminCommunityFilter[] = ["all", "appeals", "frozen", "deleted"];

/**
 * Staff oversight of communities: every community (public and private), member-limit appeals, freeze and
 * delete. The staff-only check is in admin/layout.tsx and enforced again by the API (ORGANIZER and SUPER_ADMIN).
 */
export default async function CommunitiesAdminPage({ searchParams }: { searchParams: Promise<{ filter?: string; q?: string; page?: string }> }) {
  await requireUser("/admin/communities");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const params = await searchParams;
  const filter = FILTERS.find((f) => f === params.filter) ?? "all";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 60) : "";
  const page = Math.min(Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1), 1000);
  const res = await api.admin.communities({ filter, q: q || undefined, page }, ctx);

  return (
    <CommunitiesAdminView
      data={res.success ? (res.data ?? null) : null}
      error={res.success ? null : (res.error ?? "Could not load communities.")}
      filter={filter}
      query={q}
    />
  );
}
