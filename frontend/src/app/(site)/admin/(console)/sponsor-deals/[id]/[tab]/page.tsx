import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminSponsorDealView, type SponsorDealTab } from "@/components/sponsorDeal/AdminSponsorDealView";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_TABS = new Set<SponsorDealTab>(["application", "messages", "terms", "payments", "checklist", "items"]);

const TAB_TITLES: Record<SponsorDealTab, string> = {
  application: "Application",
  messages: "Messages",
  terms: "Terms",
  payments: "Payments",
  checklist: "Checklist",
  items: "Offers & Giveaways",
};

export async function generateMetadata({ params }: { params: Promise<{ id: string; tab: string }> }): Promise<Metadata> {
  const { tab } = await params;
  const label = VALID_TABS.has(tab as SponsorDealTab) ? TAB_TITLES[tab as SponsorDealTab] : "Sponsor Deal";
  return { title: `${label} | Sponsor Deal | Admin | Rajgir Marathon` };
}

export default async function AdminSponsorDealTabPage({ params }: { params: Promise<{ id: string; tab: string }> }) {
  const { id, tab } = await params;
  if (!UUID.test(id) || !VALID_TABS.has(tab as SponsorDealTab)) notFound();
  if (tab === "application") redirect(`/admin/sponsor-deals/${id}`);

  await requireUser(`/admin/sponsor-deals/${id}/${tab}`);
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.admin.sponsorDeal(id, ctx);
  if (!res.success && res.statusCode === 404) notFound();

  return res.success && res.data ? (
    <AdminSponsorDealView deal={res.data} activeTab={tab as SponsorDealTab} />
  ) : (
    <Notice tone="error" title="This deal could not be loaded">
      {res.error ?? "Please refresh the page in a moment."}
    </Notice>
  );
}
