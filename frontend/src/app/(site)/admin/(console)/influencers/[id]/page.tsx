import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import { InfluencerDetail } from "@/components/admin/influencers/InfluencerDetail";
import { AdminActionProvider } from "@/components/admin/shared";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { withShareData } from "@/lib/shareLinks";

export const metadata: Metadata = { title: "Influencer | Admin | Rajgir Marathon" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function InfluencerAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/admin/influencers/${id}`);
  if (!UUID.test(id)) notFound();
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const [res, signups] = await Promise.all([api.admin.influencer(id, ctx), api.admin.influencerSignups(id, ctx)]);
  if (res.statusCode === 404) notFound();
  const influencer = res.data;

  return (
    <div className="space-y-6">
      <header className="border-b border-charcoal-200 pb-4">
        <Link href="/admin/influencers" className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal-600 hover:text-brand-red">
          <LuArrowLeft className="h-4 w-4" aria-hidden /> All influencers
        </Link>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{influencer?.fullName ?? "Influencer"}</h1>
      </header>
      {influencer ? (
        <AdminActionProvider>
          <InfluencerDetail influencer={influencer} links={await withShareData(influencer.referrals.links)} signups={signups.data ?? null} />
        </AdminActionProvider>
      ) : (
        <Notice tone="error">{res.error ?? "Could not load the influencer."}</Notice>
      )}
    </div>
  );
}
