"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuFlag, LuPencil, LuTrash2 } from "react-icons/lu";
import { deleteMyPackageReportAction, updateMyPackageReportAction } from "@/app/actions/tourism";
import { Badge, Button, EmptyState, Field, LinkButton, Modal, Notice, Select, Textarea } from "@/components/ui";
import type { ApiTourismPackageReport, ApiTourismPackageReportCategory } from "@/lib/api";
import { PACKAGE_REPORT_CATEGORIES, formatInstant, packageReportCategoryLabel } from "@/lib/tourismPackages";

const STATUS_BADGE: Record<string, { label: string; tone: "warning" | "success" | "neutral" }> = {
  OPEN: { label: "Open", tone: "warning" },
  RESOLVED: { label: "Resolved", tone: "success" },
  DISMISSED: { label: "Dismissed", tone: "neutral" },
};

/** Lifetime list of package reports filed by the signed-in user, with filters plus Edit and Delete for OPEN reports. */
export function MyPackageReports({
  reports,
  alwaysShow = false,
}: {
  reports: ApiTourismPackageReport[];
  alwaysShow?: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "RESOLVED" | "DISMISSED">("ALL");
  const [editing, setEditing] = useState<ApiTourismPackageReport | null>(null);
  const [category, setCategory] = useState<ApiTourismPackageReportCategory>("MISLEADING_DETAILS");
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  if (!alwaysShow && reports.length === 0) return null;

  const visible = filter === "ALL" ? reports : reports.filter((r) => r.status === filter);

  const startEdit = (r: ApiTourismPackageReport) => {
    setModalError(null);
    setCategory(r.category);
    setReason(r.reason);
    setEditing(r);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setModalError(null);
    if (reason.trim().length < 3) {
      setModalError("Describe what seems wrong (at least 3 characters).");
      return;
    }
    setBusyId(editing.id);
    const res = await updateMyPackageReportAction(editing.id, { category, reason }, editing.packageId);
    setBusyId(null);
    if (!res.success) {
      setModalError(res.error ?? "We could not update your report.");
      return;
    }
    setEditing(null);
    setNotice({ tone: "success", text: "Report updated." });
    router.refresh();
  };

  const withdraw = async (r: ApiTourismPackageReport) => {
    if (!window.confirm(`Withdraw and delete your report for "${r.snapshotTitle}"?`)) return;
    setBusyId(r.id);
    setNotice(null);
    const res = await deleteMyPackageReportAction(r.id, r.packageId);
    setBusyId(null);
    if (!res.success) {
      setNotice({ tone: "error", text: res.error ?? "We could not delete your report." });
      return;
    }
    setNotice({ tone: "success", text: "Report withdrawn." });
    router.refresh();
  };

  return (
    <section className="space-y-4" aria-labelledby="my-pkg-reports-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <LuFlag className="h-4 w-4 text-brand-red" aria-hidden />
          <h2 id="my-pkg-reports-heading" className="text-lg font-bold text-charcoal-900">
            Submitted reports
          </h2>
        </div>

        {reports.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "OPEN", "RESOLVED", "DISMISSED"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === s ? "bg-charcoal-900 text-white" : "border border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                }`}
              >
                {s === "ALL" ? `All (${reports.length})` : `${s[0]}${s.slice(1).toLowerCase()} (${reports.filter((r) => r.status === s).length})`}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {reports.length === 0 ? (
        <EmptyState
          icon={LuFlag}
          title="No reports submitted yet"
          description="If you ever spot a suspicious listing, wrong price, or misleading Google Maps link on a tourism package, use 'Report this package' and track its progress here."
          action={<LinkButton href="/tourism">Browse Tourism</LinkButton>}
        />
      ) : visible.length === 0 ? (
        <p className="rounded-card border border-dashed border-charcoal-300 bg-white px-4 py-10 text-center text-sm text-charcoal-500">
          No {filter.toLowerCase()} reports.
        </p>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => {
            const st = STATUS_BADGE[r.status] ?? { label: r.status, tone: "neutral" as const };
            const busy = busyId === r.id;
            return (
              <article key={r.id} className="rounded-card border border-charcoal-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone="heritage">{packageReportCategoryLabel(r.category)}</Badge>
                      <span className="text-xs text-charcoal-500">{formatInstant(r.createdAt)}</span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-charcoal-900">
                      {r.packageId && !r.packageDeleted ? (
                        <Link href={`/tourism/${r.packageId}`} className="hover:text-brand-red hover:underline">
                          {r.snapshotTitle}
                        </Link>
                      ) : (
                        <span>{r.snapshotTitle}</span>
                      )}
                      {r.snapshotPartnerName ? <span className="font-normal text-charcoal-500"> · {r.snapshotPartnerName}</span> : null}
                    </h3>
                    <p className="mt-1 text-sm text-charcoal-700">{r.reason}</p>
                    {r.resolutionNote ? (
                      <p className="mt-2 rounded-btn bg-surface-soft px-3 py-1.5 text-xs text-charcoal-700">
                        <strong>Admin note:</strong> {r.resolutionNote}
                      </p>
                    ) : null}
                  </div>

                  {r.status === "OPEN" ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button size="sm" variant="secondary" icon={LuPencil} disabled={busy} onClick={() => startEdit(r)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="tertiary" icon={LuTrash2} loading={busy} onClick={() => withdraw(r)}>
                        Delete
                      </Button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => !busyId && setEditing(null)}
        title="Edit report"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="md" onClick={() => setEditing(null)} disabled={Boolean(busyId)}>
              Cancel
            </Button>
            <Button size="md" onClick={saveEdit} loading={Boolean(busyId)}>
              Save changes
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Category" htmlFor="my-rep-cat" required>
            <Select id="my-rep-cat" value={category} onChange={(e) => setCategory(e.target.value as ApiTourismPackageReportCategory)}>
              {PACKAGE_REPORT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Details" htmlFor="my-rep-reason" required>
            <Textarea id="my-rep-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={500} />
          </Field>
          {modalError ? <Notice tone="error">{modalError}</Notice> : null}
        </div>
      </Modal>
    </section>
  );
}
