import type { Metadata } from "next";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import CommunityHub from "@/components/community/CommunityHub";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Community | Rajgir Marathon",
  description: "Find running clubs, ask to join, and chat with your club.",
};

/**
 * Community: signed-in members only. Communities with a group chat; discover public ones and request to join.
 * Search and paging run on the server (?q=&page=), so every community can be reached, not just the first page.
 */
export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requireUser("/community");
  const ctx = await authContext();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 60) : "";
  const page = Math.min(Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1), 1000);
  const [all, mine] = ctx ? await Promise.all([api.community.list({ q: query || undefined, page }, ctx), api.community.mine(ctx)]) : [null, null];
  const error = !all?.success || !mine?.success ? (all?.error ?? mine?.error ?? "Communities could not be loaded. Please try again.") : null;

  const canCreate =
    user.role === "TEAM_CAPTAIN" || user.role === "SCHOOL_COORDINATOR" || user.role === "CORPORATE_MANAGER";
  const quota = canCreate && ctx ? await api.community.quota(ctx) : null;

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8 lg:px-8">
          <h1 className="text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">Community</h1>
          <p className="mb-6 mt-1 max-w-2xl text-[14px] text-[var(--rd-text)]">Join a running club, school, or corporate community and chat with its members, or start one for your organization.</p>
          <CommunityHub
            communities={all?.data?.communities ?? []}
            mine={mine?.data ?? []}
            canCreate={canCreate}
            quota={quota?.success ? (quota.data ?? null) : null}
            error={error}
            query={query}
            page={all?.data?.page ?? page}
            hasMore={all?.data?.hasMore ?? false}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
