"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LuHandshake, LuSearch } from "react-icons/lu";
import { Badge, EmptyState, TextInput } from "@/components/ui";
import type { ApiAdminSponsorDealRow, ApiSponsorDealStage } from "@/lib/api";
import { APPLICATION_STATUS, STAGE, inr, when } from "./labels";

type Filter = "ALL" | "ACTION" | ApiSponsorDealStage;

/** Every sponsor with where their deal stands, unread messages first. */
export function AdminSponsorDealsList({ rows }: { rows: ApiAdminSponsorDealRow[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const needsAction = (r: ApiAdminSponsorDealRow) => r.unread > 0 || r.stage === "CHANGES_REQUESTED" || r.stage === "APPLICATION_PENDING" || r.overdueCount > 0;

  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return rows
      .filter((r) => (filter === "ALL" ? true : filter === "ACTION" ? needsAction(r) : r.stage === filter))
      .filter((r) => !text || [r.brandName, r.contact.fullName, r.contact.email, r.industry].some((v) => v?.toLowerCase().includes(text)))
      .sort((a, b) => b.unread - a.unread || (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));
  }, [rows, q, filter]);

  const counts = useMemo(() => ({ ACTION: rows.filter(needsAction).length }), [rows]);
  const FILTERS: Array<[Filter, string]> = [
    ["ALL", `All (${rows.length})`],
    ["ACTION", `Needs action (${counts.ACTION})`],
    ["NEGOTIATING", "Negotiating"],
    ["TERMS_SENT", "Terms sent"],
    ["CHANGES_REQUESTED", "Changes requested"],
    ["AGREED", "Agreed"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Filter deals" className="flex flex-wrap gap-2">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`rounded-full border px-3 py-1 text-sm ${filter === key ? "border-brand-red bg-brand-red-light text-brand-red-dark" : "border-charcoal-200 bg-white text-charcoal-700"}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="relative max-w-xs">
          <LuSearch aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400" />
          <label htmlFor="deal-search" className="sr-only">
            Search sponsors
          </label>
          <TextInput id="deal-search" className="pl-9" placeholder="Search brand or contact" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={LuHandshake} title="No sponsors here" description="Sponsors appear once they apply from the website." />
      ) : (
        <ul className="divide-y divide-charcoal-200 rounded-xl border border-charcoal-200 bg-white">
          {shown.map((r) => {
            const app = APPLICATION_STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
            const stage = STAGE[r.stage];
            return (
              <li key={r.id}>
                <Link href={`/admin/sponsor-deals/${r.id}`} className="flex flex-col gap-2 p-4 hover:bg-surface-soft sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-charcoal-900">
                      {r.brandName}
                      {r.unread ? <Badge tone="brand">{r.unread} new message{r.unread === 1 ? "" : "s"}</Badge> : null}
                    </p>
                    <p className="text-xs text-charcoal-500">
                      {r.contact.fullName} · {r.contact.email} · {r.industry}
                    </p>
                    <p className="text-xs text-charcoal-500">Last activity {when(r.lastMessageAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone={app.tone}>{app.label}</Badge>
                    <Badge tone={stage.tone}>{stage.label}</Badge>
                    <span className="text-charcoal-700">
                      Agreed {inr(r.agreedInr)}
                      {r.agreedTier ? ` (${r.agreedTier})` : ""} · paid {inr(r.paidInr)}
                      {r.requestedInr ? ` · to pay ${inr(r.requestedInr)}` : ""}
                    </span>
                    {r.overdueCount ? <Badge tone="error">{r.overdueCount} overdue</Badge> : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
