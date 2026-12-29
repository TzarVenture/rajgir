"use client";

/* eslint-disable @next/next/no-img-element -- thumbnails of reported photos */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { resolveFeedReportAction } from "@/app/actions/feed";
import { resolveStatusReportAction } from "@/app/actions/statuses";
import { REPORT_REASON_LABELS } from "@/components/feed/ReportPostDialog";
import { Badge, Notice, buttonClasses } from "@/components/ui";
import type { ApiFeedReport, ApiFeedReportList, ApiFeedReportStatus } from "@/lib/api";

const FILTERS: Array<{ value: ApiFeedReportStatus | "ALL"; label: string }> = [
  { value: "PENDING", label: "Waiting" },
  { value: "REMOVED", label: "Removed" },
  { value: "DISMISSED", label: "Kept" },
  { value: "ALL", label: "All" },
];

const KINDS = {
  feed: { tab: "feed", noun: "post", Noun: "Post", resolve: resolveFeedReportAction },
  status: { tab: "status", noun: "status", Noun: "Status", resolve: resolveStatusReportAction },
} as const;

type ReportRow = Omit<ApiFeedReport, "post"> & {
  post: Pick<ApiFeedReport["post"], "id" | "body" | "media" | "reportCount"> & { author: { name: string }; hasVideoLink?: boolean; note?: string };
};
export type ReportRows = Omit<ApiFeedReportList, "reports"> & { reports: ReportRow[] };

/** Reported feed posts or runner statuses: what was posted, why it was reported, and Remove or Keep. */
export function FeedReportsPanel({ kind = "feed", data, error, status }: { kind?: keyof typeof KINDS; data: ReportRows | null; error: string | null; status: ApiFeedReportStatus | "ALL" }) {
  const { tab, noun, Noun, resolve: decide } = KINDS[kind];
  const href = (value: string, page = 1) => `/admin/moderation-reports?tab=${tab}&feed=${value}${page > 1 ? `&page=${page}` : ""}`;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  function resolve(id: string, action: "REMOVE" | "DISMISS") {
    if (action === "REMOVE" && !window.confirm(`Remove this ${noun} for everyone?`)) return;
    setProblem(null);
    startTransition(async () => {
      const res = await decide(id, action);
      if (!res.success) return setProblem(res.error ?? "Could not save the decision.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <nav aria-label="Report status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f.value} href={href(f.value)} aria-current={status === f.value ? "page" : undefined} className={buttonClasses({ variant: status === f.value ? "primary" : "secondary", size: "sm" })}>
            {f.label}
          </Link>
        ))}
      </nav>
      {error ? <Notice tone="warning">{error}</Notice> : null}
      {problem ? <Notice tone="error">{problem}</Notice> : null}
      {data && data.reports.length === 0 ? (
        <p className="rounded-card border border-dashed border-charcoal-300 bg-white px-4 py-10 text-center text-sm text-charcoal-500">No {kind} reports here.</p>
      ) : null}
      <ul className="space-y-3">
        {data?.reports.map((r) => (
          <li key={r.id} className="space-y-3 rounded-card border border-charcoal-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-charcoal-900">{REPORT_REASON_LABELS[r.reason] ?? r.reason}</p>
              <Badge tone={r.status === "PENDING" ? "warning" : "neutral"}>{r.status === "PENDING" ? "Waiting" : r.status === "REMOVED" ? "Removed" : "Kept"}</Badge>
            </div>
            <p className="text-xs text-charcoal-500">
              Reported by {r.reporter} on {new Date(r.createdAt).toLocaleDateString("en-IN")}
              {r.post.reportCount > 1 ? ` · ${r.post.reportCount} reports on this ${noun}` : ""}
              {r.resolvedBy ? ` · Decided by ${r.resolvedBy}` : ""}
            </p>
            {r.details ? <p className="text-sm text-charcoal-700">“{r.details}”</p> : null}
            <div className="rounded-card bg-charcoal-50 p-3">
              <p className="text-xs font-semibold text-charcoal-700">{Noun} by {r.post.author.name}</p>
              {r.post.body ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-charcoal-900">{r.post.body}</p> : null}
              {r.post.media.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.post.media.map((m) => (
                    <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" className="block h-20 w-20 overflow-hidden rounded-md border border-charcoal-200">
                      {m.kind === "IMAGE" ? <img src={m.url} alt="Reported photo" className="h-full w-full object-cover" /> : <video src={m.url} className="h-full w-full object-cover" />}
                    </a>
                  ))}
                </div>
              ) : null}
              {r.post.note ? <p className="mt-1 text-xs text-charcoal-500">{r.post.note}</p> : null}
              {r.post.hasVideoLink ? <p className="mt-1 text-xs text-charcoal-500">Includes a linked video.</p> : null}
            </div>
            {r.status === "PENDING" ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={pending} onClick={() => resolve(r.id, "REMOVE")} className={buttonClasses({ variant: "primary", size: "sm" })}>
                  Remove {noun}
                </button>
                <button type="button" disabled={pending} onClick={() => resolve(r.id, "DISMISS")} className={buttonClasses({ variant: "secondary", size: "sm" })}>
                  Keep {noun}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {data && data.totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm text-charcoal-600">
          {data.page > 1 ? <Link href={href(status, data.page - 1)}>← Newer</Link> : <span />}
          <span>
            Page {data.page} of {data.totalPages}
          </span>
          {data.page < data.totalPages ? <Link href={href(status, data.page + 1)}>Older →</Link> : <span />}
        </div>
      ) : null}
    </div>
  );
}
