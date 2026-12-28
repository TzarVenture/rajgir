import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import CommunityManage, { type ManageTab } from "@/components/community/CommunityManage";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Manage Community | Rajgir Marathon 2027",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS: ManageTab[] = ["members", "requests", "attendance", "settings"];

/**
 * Running one community from the user panel: members, join requests, attendance, settings. Owners and admins only;
 * anyone else is sent to the community's public page. Data is loaded here, so a live refresh re-reads it all.
 */
export default async function ManageCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; created?: string; added?: string; days?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  await requireUser(`/dashboard/communities/${id}`);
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
  if (community.myRole !== "OWNER" && community.myRole !== "ADMIN") redirect(`/community/${id}`);

  const [members, requests] = await Promise.all([api.community.members(id, ctx), api.community.requests(id, ctx)]);
  // Attendance is what a manager comes back for; a community just created starts on its members.
  const tab: ManageTab = TABS.includes(query.tab as ManageTab) ? (query.tab as ManageTab) : query.created === "1" ? "members" : "attendance";
  const added = Math.max(Number.parseInt(query.added ?? "0", 10) || 0, 0);
  const days = Math.min(Math.max(Number.parseInt(query.days ?? "30", 10) || 30, 1), 400);
  const report = tab === "attendance" ? await api.training.report(id, days, ctx) : null;

  return (
    <Shell>
      <CommunityManage
        community={community}
        members={members.data ?? []}
        requests={requests.data ?? []}
        loadError={!members.success ? (members.error ?? "Members could not be loaded.") : !requests.success ? (requests.error ?? "Requests could not be loaded.") : null}
        tab={tab}
        justCreated={query.created === "1"}
        added={added}
        training={report ? { report: report.data ?? null, error: report.success ? null : (report.error ?? null), days } : null}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rd !bg-transparent mx-auto w-full max-w-[1120px] text-[var(--rd-ink)]">
      <Link href="/dashboard/communities" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--rd-text)] hover:text-[var(--rd-ink)]">
        <LuArrowLeft className="h-4 w-4" aria-hidden /> My communities
      </Link>
      <div className="mt-3">{children}</div>
    </div>
  );
}
