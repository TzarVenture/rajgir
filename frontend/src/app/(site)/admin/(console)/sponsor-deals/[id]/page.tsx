import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminSponsorDealView } from "@/components/sponsorDeal/AdminSponsorDealView";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sponsor Deal | Admin | Rajgir Marathon",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminSponsorDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/admin/sponsor-deals/${id}`);
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.admin.sponsorDeal(id, ctx);
  if (!res.success && res.statusCode === 404) notFound();

  return res.success && res.data ? (
    <AdminSponsorDealView deal={res.data} />
  ) : (
    <Notice tone="error" title="This deal could not be loaded">
      {res.error ?? "Please refresh the page in a moment."}
    </Notice>
  );
}
