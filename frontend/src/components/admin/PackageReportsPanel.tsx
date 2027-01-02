"use client";

import { useState } from "react";
import Link from "next/link";
import { LuExternalLink, LuEyeOff, LuTrash2 } from "react-icons/lu";
import { adminDeletePackageReportAction, adminResolvePackageReportAction } from "@/app/actions/tourism";
import { Badge, Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismPackageReport, ApiTourismPackageReportAction } from "@/lib/api";
import { formatInr, formatInstant, packageReportCategoryLabel } from "@/lib/tourismPackages";

const STATUS_BADGE: Record<string, { label: string; tone: "warning" | "success" | "neutral" }> = {
  OPEN: { label: "Open", tone: "warning" },
  RESOLVED: { label: "Resolved", tone: "success" },
  DISMISSED: { label: "Dismissed", tone: "neutral" },
};

const ACTION_LABEL: Record<string, string> = {
  NONE: "No package action",
  HID_PACKAGE: "Package hidden",
  DELETED_PACKAGE: "Package deleted",
};

/** Admin panel for tourism package reports inside Moderation Reports: inspect snapshot, resolve/hide/delete package, dismiss, or delete report. */
export function PackageReportsPanel({
  reports,
  onDone,
}: {
  reports: ApiTourismPackageReport[];
  onDone: (msg: { tone: "success" | "error"; text: string }) => void;
}) {
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "RESOLVED" | "DISMISSED">("OPEN");
  const [dialog, setDialog] = useState<{
    report: ApiTourismPackageReport;
    status: "RESOLVED" | "DISMISSED";
    action: ApiTourismPackageReportAction;
  } | null>(null);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const visible = filter === "ALL" ? reports : reports.filter((r) => r.status === filter);

  const confirmResolve = async () => {
    if (!dialog) return;
    setDialogError(null);
    setBusyId(dialog.report.id);
    const res = await adminResolvePackageReportAction(dialog.report.id, {
      status: dialog.status,
      action: dialog.action,
      note: note.trim() || undefined,
    });
    setBusyId(null);
    if (!res.success) {
      setDialogError(res.error ?? "Could not update this report.");
      return;
    }
    setDialog(null);
    setNote("");
    onDone({
      tone: "success",
      text: `Report ${dialog.status === "DISMISSED" ? "dismissed" : "resolved"}${res.data && res.data.closed > 1 ? ` (closed ${res.data.closed} open reports on this package)` : ""}.`,
    });
  };

  const deleteReport = async (r: ApiTourismPackageReport) => {
    if (!window.confirm(`Permanently delete this report for "${r.snapshotTitle}"?`)) return;
    setBusyId(r.id);
    const res = await adminDeletePackageReportAction(r.id);
    setBusyId(null);
    if (!res.success) {
      onDone({ tone: "error", text: res.error ?? "Could not delete this report." });
      return;
    }
    onDone({ tone: "success", text: "Package report deleted." });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["OPEN", "RESOLVED", "DISMISSED", "ALL"] as const).map((s) => (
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

      {visible.length === 0 ? (
        <p className="rounded-card border border-dashed border-charcoal-300 bg-white px-4 py-10 text-center text-sm text-charcoal-500">
          No {filter === "ALL" ? "" : `${filter.toLowerCase()} `}package reports.
        </p>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => {
            const st = STATUS_BADGE[r.status] ?? { label: r.status, tone: "neutral" as const };
            const busy = busyId === r.id;
            return (
              <article key={r.id} className="rounded-card border border-charcoal-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone="heritage">{packageReportCategoryLabel(r.category)}</Badge>
                      {r.action && r.action !== "NONE" ? <Badge tone="error">{ACTION_LABEL[r.action] ?? r.action}</Badge> : null}
                      <span className="text-xs text-charcoal-500">{formatInstant(r.createdAt)}</span>
                    </div>

                    <h3 className="text-base font-bold text-charcoal-900">
                      {r.packageId && !r.packageDeleted ? (
                        <Link href={`/tourism/${r.packageId}`} target="_blank" className="hover:text-brand-red hover:underline">
                          {r.snapshotTitle}
                        </Link>
                      ) : (
                        <span>
                          {r.snapshotTitle} <span className="text-xs font-normal text-charcoal-500">(deleted)</span>
                        </span>
                      )}
                      {r.snapshotPartnerName ? <span className="text-sm font-normal text-charcoal-600"> · {r.snapshotPartnerName}</span> : null}
                    </h3>

                    <p className="text-xs text-charcoal-500">
                      Reported by <strong>{r.reporterName}</strong>
                      {r.reporterRole ? ` (${r.reporterRole.replace(/_/g, " ")})` : ""}
                      {r.reporterEmail ? ` · ${r.reporterEmail}` : ""} · Snapshot price: {formatInr(r.snapshotPriceInr)}
                    </p>

                    <p className="rounded-btn bg-surface-soft px-3 py-2 text-sm text-charcoal-800">{r.reason}</p>

                    {r.snapshotMapsUrl ? (
                      <a
                        href={r.snapshotMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline"
                      >
                        Check reported Google Maps link <LuExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    ) : null}

                    {r.resolutionNote ? (
                      <p className="text-xs text-charcoal-600">
                        <strong>Resolution note ({r.resolvedBy ?? "Admin"}):</strong> {r.resolutionNote}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {r.status === "OPEN" ? (
                      <>
                        {!r.packageDeleted ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={LuEyeOff}
                            disabled={busy}
                            onClick={() => {
                              setDialogError(null);
                              setNote("");
                              setDialog({ report: r, status: "RESOLVED", action: "HIDE_PACKAGE" });
                            }}
                          >
                            Hide package
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => {
                            setDialogError(null);
                            setNote("");
                            setDialog({ report: r, status: "RESOLVED", action: "NONE" });
                          }}
                        >
                          Resolve
                        </Button>
                        <Button
                          size="sm"
                          variant="tertiary"
                          disabled={busy}
                          onClick={() => {
                            setDialogError(null);
                            setNote("");
                            setDialog({ report: r, status: "DISMISSED", action: "NONE" });
                          }}
                        >
                          Dismiss
                        </Button>
                      </>
                    ) : null}
                    <Button size="sm" variant="tertiary" icon={LuTrash2} loading={busy} onClick={() => deleteReport(r)}>
                      Delete report
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(dialog)}
        onClose={() => !busyId && setDialog(null)}
        title={
          dialog?.action === "HIDE_PACKAGE"
            ? "Hide package & resolve report"
            : dialog?.status === "DISMISSED"
              ? "Dismiss report"
              : "Resolve report"
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="md" onClick={() => setDialog(null)} disabled={Boolean(busyId)}>
              Cancel
            </Button>
            <Button size="md" onClick={confirmResolve} loading={Boolean(busyId)}>
              Confirm
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-700">
            Package: <strong>{dialog?.report.snapshotTitle}</strong>
            {dialog?.action === "HIDE_PACKAGE" ? " — this immediately hides the listing from guests and notifies the partner." : ""}
          </p>
          <Field label="Note (optional, shown to reporter / partner)" htmlFor="admin-pkg-rep-note">
            <Textarea
              id="admin-pkg-rep-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder="Explain what was checked or what action is required."
            />
          </Field>
          {dialogError ? <Notice tone="error">{dialogError}</Notice> : null}
        </div>
      </Modal>
    </div>
  );
}
