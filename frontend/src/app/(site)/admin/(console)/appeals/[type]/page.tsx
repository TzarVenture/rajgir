import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppealsView } from "@/components/admin/AppealsView";
import { APPEAL_META, isAppealKind } from "@/lib/admin/appeals";
import { loadAppeals } from "@/lib/admin/appeals.server";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

type Props = { params: Promise<{ type: string }>; searchParams: Promise<{ status?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type } = await params;
  return { title: `${isAppealKind(type) ? APPEAL_META[type].label : "Appeals"} | Admin | Rajgir Marathon` };
}

/** One appeal queue: open items (default) or every item with its decision (?status=all). Staff only (admin/layout.tsx and the API). */
export default async function AppealQueuePage({ params, searchParams }: Props) {
  const { type } = await params;
  await requireUser(`/admin/appeals/${type}`);
  if (!isAppealKind(type)) notFound();
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const status = (await searchParams).status === "all" ? "all" : "pending";
  const [summary, data] = await Promise.all([api.admin.appealsSummary(ctx), loadAppeals(type, status, ctx)]);

  return <AppealsView view={type} rows={data.rows} status={status} counts={summary.success ? (summary.data ?? null) : null} error={data.error} />;
}
