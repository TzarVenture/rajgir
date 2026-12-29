import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminVendorDetail } from "@/components/vendorOps/AdminVendorDetail";
import { AdminVendorOpsPanel } from "@/components/admin/vendors/AdminVendorOpsPanel";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Vendor | Admin | Rajgir Marathon",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminVendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/admin/vendors/${id}`);
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const [res, stallsRes] = await Promise.all([api.admin.vendor(id, ctx), api.admin.stalls(ctx)]);
  if (!res.success && res.statusCode === 404) notFound();

  const availableStalls = stallsRes.success && stallsRes.data ? stallsRes.data : [];

  return res.success && res.data ? (
    <div className="space-y-6">
      <AdminVendorDetail data={res.data} />
      <AdminVendorOpsPanel
        vendorId={id}
        maxStallLimit={res.data.vendor.maxStallLimit ?? 2}
        ownedStalls={res.data.vendor.expoStalls ?? (res.data.vendor.expoStall ? [res.data.vendor.expoStall] : [])}
        availableStalls={availableStalls}
        documentRequests={res.data.vendor.documentRequests ?? []}
      />
    </div>
  ) : (
    <Notice tone="error" title="This vendor could not be loaded">
      {res.error ?? "Please refresh the page in a moment."}
    </Notice>
  );
}
