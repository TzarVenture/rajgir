import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import CreateCommunityForm from "@/components/community/CommunityForm";
import CommunityQuotaPanel from "@/components/community/CommunityQuotaPanel";
import { Alert } from "@/components/community/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Create a community | Rajgir Marathon",
};

const ORG_LABEL: Record<string, string> = {
  TEAM_CAPTAIN: "your club",
  SCHOOL_COORDINATOR: "your school",
  CORPORATE_MANAGER: "your company",
};

/**
 * Team captains, school coordinators and corporate managers create communities here (5 each unless the
 * organisers raise it). At the limit the form gives way to the request for more.
 */
export default async function NewCommunityPage() {
  const user = await requireUser("/community/new");
  const orgLabel = ORG_LABEL[user.role ?? ""];
  if (!orgLabel) redirect("/community");

  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const [quota, roster] = await Promise.all([api.community.quota(ctx), api.community.roster(ctx)]);
  const loadError = !quota.success || !quota.data ? (quota.error ?? "Could not load your community limit.") : !roster.success ? (roster.error ?? "Could not load your runners.") : null;
  const atLimit = quota.data ? quota.data.remaining === 0 : false;

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[760px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
          <Link href="/community" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--rd-text)] hover:text-[var(--rd-ink)]">
            <LuArrowLeft className="h-4 w-4" aria-hidden /> All communities
          </Link>
          <h1 className="mt-3 text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">Create a community</h1>
          <p className="mb-5 mt-1 text-[14px] text-[var(--rd-text)]">A home for {orgLabel}: a member list, join requests, and a group chat.</p>
          {loadError || !quota.data ? (
            <Alert tone="bad">{loadError}</Alert>
          ) : (
            <div className="space-y-4 sm:space-y-5">
              <CommunityQuotaPanel quota={quota.data} />
              {atLimit ? null : <CreateCommunityForm orgLabel={orgLabel} runners={roster.data ?? []} />}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
