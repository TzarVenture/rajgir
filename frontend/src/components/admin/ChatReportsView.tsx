"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LuX } from "react-icons/lu";
import { resolveChatReportAction } from "@/app/actions/chatReports";
import { Badge, Button, Notice, type BadgeTone } from "@/components/ui";
import type { ApiChatReport, ApiChatReportAction, ApiChatReportList, ApiChatReportStatus } from "@/lib/api";
import { AdminTable, formatDateTime, td } from "./shared";

const STATUS_META: Record<ApiChatReportStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Needs review", tone: "warning" },
  UNDER_REVIEW: { label: "Under review", tone: "neutral" },
  RESOLVED: { label: "Action taken", tone: "success" },
  DISMISSED: { label: "Dismissed", tone: "neutral" },
};

const ACTION_LABELS: Record<ApiChatReportAction, string> = {
  NONE: "No action",
  WARNING: "Warning sent",
  USER_SUSPENDED: "Account suspended",
};

const FILTERS: Array<{ value: ApiChatReportStatus | null; label: string }> = [
  { value: null, label: "All" },
  { value: "PENDING", label: "Needs review" },
  { value: "UNDER_REVIEW", label: "Under review" },
  { value: "RESOLVED", label: "Action taken" },
  { value: "DISMISSED", label: "Dismissed" },
];

const roleText = (role: string | null) => (role ? role.replace(/_/g, " ").toLowerCase() : "user");

function href(status: ApiChatReportStatus | null, page = 1, basePath = "/admin/chat-reports") {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

/** Reported chats: filter, open a report to see the saved messages, then record a decision (optionally suspending the account). */
export function ChatReportsView({
  data,
  error,
  status,
  embedded = false,
  basePath = "/admin/chat-reports",
}: {
  data: ApiChatReportList | null;
  error: string | null;
  status: ApiChatReportStatus | null;
  embedded?: boolean;
  basePath?: string;
}) {
  const [selected, setSelected] = useState<ApiChatReport | null>(null);

  return (
    <div className="space-y-4">
      {embedded ? null : (
        <div>
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Chat Reports</h1>
          <p className="mt-1 text-sm text-charcoal-600">Conversations people reported, with the latest messages saved at the time of the report.</p>
        </div>
      )}

      <nav aria-label="Filter reports" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.label}
            href={href(f.value, 1, basePath)}
            aria-current={f.value === status ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${f.value === status ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {error ? <Notice tone="warning">{error}</Notice> : null}

      <AdminTable columns={["Reported person", "Reported by", "Reason", "Messages", "Reported", "Status", ""]} empty="No reports." isEmpty={!data || data.reports.length === 0} caption="Chat reports">
        {data?.reports.map((r) => (
          <tr key={r.id}>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{r.reportedUser.name}</p>
              <p className="text-xs capitalize text-charcoal-500">{roleText(r.reportedUser.role)}</p>
            </td>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{r.reporter.name}</p>
              <p className="text-xs capitalize text-charcoal-500">{roleText(r.reporter.role)}</p>
            </td>
            <td className={`${td} max-w-xs`}>
              <p className="font-semibold text-charcoal-900">{r.reason}</p>
              {r.description ? <p className="truncate text-xs text-charcoal-500">{r.description}</p> : null}
            </td>
            <td className={`${td} tabular-nums`}>{r.evidence.length}</td>
            <td className={`${td} whitespace-nowrap text-charcoal-600`}>{formatDateTime(r.createdAt)}</td>
            <td className={td}>
              <Badge tone={STATUS_META[r.status].tone}>{STATUS_META[r.status].label}</Badge>
            </td>
            <td className={`${td} text-right`}>
              <Button type="button" variant="secondary" size="sm" onClick={() => setSelected(r)}>
                Review
              </Button>
            </td>
          </tr>
        ))}
      </AdminTable>

      {data && data.totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm text-charcoal-600">
          <span>
            Page {data.page} of {data.totalPages} ({data.total} reports)
          </span>
          <span className="flex gap-2">
            {data.page > 1 ? (
              <Link href={href(status, data.page - 1, basePath)} className="rounded-lg border border-charcoal-200 px-3 py-1.5 font-semibold hover:border-charcoal-400">
                Previous
              </Link>
            ) : null}
            {data.page < data.totalPages ? (
              <Link href={href(status, data.page + 1, basePath)} className="rounded-lg border border-charcoal-200 px-3 py-1.5 font-semibold hover:border-charcoal-400">
                Next
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}

      {selected ? <ReviewDialog report={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}

function ReviewDialog({ report, onClose }: { report: ApiChatReport; onClose: () => void }) {
  const router = useRouter();
  const [decision, setDecision] = useState<"RESOLVED" | "UNDER_REVIEW" | "DISMISSED">(report.status === "DISMISSED" ? "DISMISSED" : report.status === "UNDER_REVIEW" ? "UNDER_REVIEW" : "RESOLVED");
  const [action, setAction] = useState<ApiChatReportAction>(report.actionTaken === "NONE" ? "WARNING" : report.actionTaken);
  const [notes, setNotes] = useState(report.adminNotes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Only a final decision can act on the account; dismissing or keeping it open never does.
  const effectiveAction: ApiChatReportAction = decision === "RESOLVED" ? action : "NONE";
  const suspending = effectiveAction === "USER_SUSPENDED";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await resolveChatReportAction(report.id, { status: decision, actionTaken: effectiveAction, adminNotes: notes.trim() || undefined });
      if (!res.success) return setError(res.error ?? "Could not save the decision.");
      onClose();
      router.refresh();
    });
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="review-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4" onClick={pending ? undefined : onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-card bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-charcoal-200 px-5 py-4">
          <div>
            <h2 id="review-title" className="text-base font-extrabold text-charcoal-900">
              Review report
            </h2>
            <p className="text-xs text-charcoal-500">
              #{report.id.slice(0, 8)} · {formatDateTime(report.createdAt)}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={pending} aria-label="Close" className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-charcoal-600 hover:bg-charcoal-100">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-charcoal-200 p-3">
              <dt className="text-xs text-charcoal-500">Reported by</dt>
              <dd className="font-semibold text-charcoal-900">{report.reporter.name}</dd>
              <dd className="text-xs capitalize text-charcoal-500">{roleText(report.reporter.role)}</dd>
            </div>
            <div className="rounded-lg border border-charcoal-200 p-3">
              <dt className="text-xs text-charcoal-500">Reported person</dt>
              <dd className="font-semibold text-charcoal-900">{report.reportedUser.name}</dd>
              <dd className="text-xs capitalize text-charcoal-500">{roleText(report.reportedUser.role)}</dd>
            </div>
          </dl>

          <div>
            <p className="text-sm font-semibold text-charcoal-900">{report.reason}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-charcoal-700">{report.description || "No details given."}</p>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold uppercase text-charcoal-500">Messages ({report.evidence.length}), saved when the report was made</p>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-charcoal-200 bg-charcoal-50 p-3">
              {report.evidence.length === 0 ? <p className="py-3 text-center text-sm text-charcoal-500">No messages were saved.</p> : null}
              {report.evidence.map((m) => {
                const reported = m.senderId === report.reportedUser.id;
                return (
                  <div key={m.id} className={`rounded-lg border p-2.5 text-sm ${reported ? "border-red-200 bg-red-50" : "border-charcoal-200 bg-white"}`}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                      <span className={`font-semibold ${reported ? "text-red-700" : "text-charcoal-900"}`}>
                        {m.senderName}
                        {reported ? ", reported" : ""}
                      </span>
                      <span className="text-charcoal-500">{formatDateTime(m.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-line text-charcoal-800">{m.body}</p>
                    {m.deleted ? <p className="mt-1 text-xs italic text-charcoal-500">Removed by the sender or a moderator</p> : null}
                  </div>
                );
              })}
            </div>
          </div>

          {report.resolvedAt ? (
            <p className="text-xs text-charcoal-500">
              Last decision: {ACTION_LABELS[report.actionTaken]}
              {report.resolvedBy ? ` by ${report.resolvedBy}` : ""}, {formatDateTime(report.resolvedAt)}
            </p>
          ) : null}

          <div className="grid gap-3 border-t border-charcoal-200 pt-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-charcoal-700">Decision</span>
              <select value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)} className="h-10 w-full rounded-lg border border-charcoal-300 bg-white px-3 text-sm">
                <option value="RESOLVED">Action taken</option>
                <option value="UNDER_REVIEW">Keep under review</option>
                <option value="DISMISSED">Dismiss, no violation</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-charcoal-700">Action on the reported person</span>
              <select value={effectiveAction} onChange={(e) => setAction(e.target.value as ApiChatReportAction)} disabled={decision !== "RESOLVED"} className="h-10 w-full rounded-lg border border-charcoal-300 bg-white px-3 text-sm disabled:bg-charcoal-100">
                <option value="WARNING">Warning (notify reported user)</option>
                <option value="USER_SUSPENDED">Suspend the account</option>
                <option value="NONE">None</option>
              </select>
            </label>
          </div>

          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-charcoal-700">{effectiveAction === "WARNING" && decision === "RESOLVED" ? "Warning message (sent to the reported user)" : "Moderation note (staff only)"}</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 1000))} rows={2} placeholder={effectiveAction === "WARNING" && decision === "RESOLVED" ? "What the reported user will read" : "Internal note, never shown to the user"} className="w-full resize-none rounded-lg border border-charcoal-300 px-3 py-2 text-sm" />
          </label>

          {suspending ? <Notice tone="warning">Suspending signs {report.reportedUser.name} out of chat straight away and blocks their sign-in until an admin reactivates the account.</Notice> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-charcoal-200 px-5 py-3">
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" loading={pending}>
            {suspending ? "Suspend and save" : "Save decision"}
          </Button>
        </div>
      </form>
    </div>
  );
}
