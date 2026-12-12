import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import CommunityDetail, { type CommunityTab } from "@/components/community/CommunityDetail";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Community | Rajgir Marathon",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS: CommunityTab[] = ["about", "members", "requests", "settings"];

/**
 * One community's info page, like a group chat's "Group info": about, members, join requests and settings.
 * Members and managers get their data loaded here, so a live refresh re-reads everything in one go.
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
  const isManager = community.myRole === "OWNER" || community.myRole === "ADMIN";

  const [members, requests] = await Promise.all([
    isMember ? api.community.members(id, ctx) : Promise.resolve(null),
    isManager ? api.community.requests(id, ctx) : Promise.resolve(null),
  ]);

  const wanted = TABS.includes(query.tab as CommunityTab) ? (query.tab as CommunityTab) : "about";
  // Tabs someone cannot use fall back to About.
  const tab: CommunityTab = (wanted === "members" && !isMember) || ((wanted === "requests" || wanted === "settings") && !isManager) ? "about" : wanted;
  const added = Math.max(Number.parseInt(query.added ?? "0", 10) || 0, 0);

  return (
    <Shell>
      <CommunityDetail
        community={community}
        members={members?.data ?? null}
        requests={requests?.data ?? null}
        loadError={members && !members.success ? (members.error ?? "Members could not be loaded.") : requests && !requests.success ? (requests.error ?? "Requests could not be loaded.") : null}
        tab={tab}
        justCreated={query.created === "1"}
        added={added}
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
