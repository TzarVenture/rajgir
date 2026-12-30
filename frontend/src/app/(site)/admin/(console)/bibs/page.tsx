import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BibsAdminView } from "@/components/admin/BibsAdminView";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { Notice } from "@/components/ui";
import { api, type ApiBibStatus } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Bibs & RFID | Admin | Rajgir Marathon",
};

const STATUSES: ApiBibStatus[] = ["AVAILABLE", "ASSIGNED", "ISSUED", "LOST", "DAMAGED", "VOID"];

export default async function AdminBibsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; race?: string; page?: string; tab?: string; bucket?: string }>;
}) {
  await requireUser("/admin/bibs");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const bucket = ["paid", "unpaid", "registered", "unregistered"].includes(sp.bucket ?? "") ? (sp.bucket as string) : "paid";
  const [res, runnersRes] = await Promise.all([
    api.adminBibs.list(
      {
        q: sp.q?.trim() || undefined,
        status,
        raceCategoryId: sp.race?.trim() || undefined,
        page,
        limit: 50,
      },
      ctx,
    ),
    api.adminBibs.runners({ bucket, q: sp.q?.trim() || undefined }, ctx),
  ]);

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Bibs & RFID"
        subtitle="Manage sequential 4–6 digit numeric bibs grouped by race category for paid runners, voided history, bulk uploads, and runner status oversight."
      />
      {res.success && res.data ? (
        <BibsAdminView
          data={res.data}
          runnersData={runnersRes.success && runnersRes.data ? runnersRes.data : null}
          initialTab={sp.tab === "inventory" ? "bibs" : "runners"}
          filter={{ q: sp.q?.trim() || undefined, status, raceCategoryId: sp.race?.trim() || undefined, page, bucket }}
        />
      ) : (
        <Notice tone="error" title="Could not load bibs">
          {res.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
