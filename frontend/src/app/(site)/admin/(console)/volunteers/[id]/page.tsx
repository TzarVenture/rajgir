import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminVolunteerDetail } from "@/components/volunteerOps/AdminVolunteerDetail";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { nowMs } from "@/lib/event";

export const metadata: Metadata = {
  title: "Volunteer | Admin | Rajgir Marathon",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminVolunteerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/admin/volunteers/${id}`);
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.admin.volunteer(id, ctx);
  if (!res.success && res.statusCode === 404) notFound();

  return res.success && res.data ? (
    <AdminVolunteerDetail data={res.data} now={nowMs()} />
  ) : (
    <Notice tone="error" title="This volunteer could not be loaded">
      {res.error ?? "Please refresh the page in a moment."}
    </Notice>
  );
}
