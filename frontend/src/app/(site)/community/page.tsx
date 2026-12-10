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

/** Community: signed-in members only. Club communities with a group chat; discover clubs and request to join. */
export default async function CommunityPage() {
  const user = await requireUser("/community");
  const ctx = await authContext();
  const [all, mine] = ctx ? await Promise.all([api.community.list(undefined, ctx), api.community.mine(ctx)]) : [null, null];
  const error = !all?.success || !mine?.success ? (all?.error ?? mine?.error ?? "Communities could not be loaded. Please try again.") : null;

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <h1 className="text-[24px] font-semibold leading-8 tracking-[-0.02em]">Community</h1>
          <p className="mb-6 mt-1 text-[14px] text-[var(--rd-text)]">Join a running club and chat with its members, or start a community for your own club.</p>
          <CommunityHub communities={all?.data ?? []} mine={mine?.data ?? []} isCaptain={user.role === "TEAM_CAPTAIN"} error={error} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
