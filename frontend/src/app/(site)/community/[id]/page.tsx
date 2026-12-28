import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import CommunityProfile, { type ProfileTab } from "@/components/community/CommunityProfile";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Community | Rajgir Marathon",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One community as members and visitors see it: about, members, join, leave, and the way into the chat.
 * Managing it (members, requests, settings) lives in the user panel at /dashboard/communities/[id];
 * old links to the manager tabs here are sent there.
 */
export default async function CommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; created?: string; added?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  await requireUser(`/community/${id}`);
  if (!UUID.test(id)) notFound();

  // Links from before the split (notifications, bookmarks): the manager tabs moved to the panel.
  if (query.tab === "requests" || query.tab === "settings" || query.created === "1") {
    const qs = new URLSearchParams();
    if (query.tab === "requests" || query.tab === "settings") qs.set("tab", query.tab);
    if (query.created === "1") qs.set("created", "1");
    if (query.added) qs.set("added", query.added);
    redirect(`/dashboard/communities/${id}${qs.size ? `?${qs}` : ""}`);
  }

  const ctx = await authContext();
  if (!ctx) notFound();

  const detail = await api.community.detail(id, ctx);
  if (!detail.success || !detail.data) {
    if (detail.statusCode === 404 || detail.statusCode === 400) notFound();
    return (
      <Shell>
        <p role="alert" className="rounded-lg bg-[#FDECEC] px-4 py-3 text-[14px] text-[#B4141A]">
          {detail.error ?? "This community could not be loaded. Please try again."}
        </p>
      </Shell>
    );
  }
  const community = detail.data;
  const isMember = community.myRole !== null;
  const members = isMember ? await api.community.members(id, ctx) : null;
  const tab: ProfileTab = query.tab === "members" && isMember ? "members" : "about";
  const training = isMember && tab === "about" ? await api.training.mine(id, ctx) : null;

  return (
    <Shell>
      <CommunityProfile
        community={community}
        members={members?.data ?? null}
        loadError={members && !members.success ? (members.error ?? "Members could not be loaded.") : null}
        tab={tab}
        training={training?.data ?? null}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8 lg:px-8">
          <Link href="/community" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--rd-text)] hover:text-[var(--rd-ink)]">
            <LuArrowLeft className="h-4 w-4" aria-hidden /> All communities
          </Link>
          <div className="mt-3">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
