"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuHandshake, LuMessageSquare, LuSearch } from "react-icons/lu";
import { Badge, EmptyState, TextInput } from "@/components/ui";
import type { ApiAdminSponsorDealRow, ApiSponsorDealStage } from "@/lib/api";
import { APPLICATION_STATUS, STAGE, inr, when } from "./labels";
import { useSponsorLive } from "./useSponsorLive";

type Filter = "ALL" | "ACTION" | "UNREAD" | ApiSponsorDealStage;

/** Every sponsor with where their deal stands, message previews, and unread messages first. */
export function AdminSponsorDealsList({ rows }: { rows: ApiAdminSponsorDealRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");

  useSponsorLive(() => router.refresh());
  const needsAction = (r: ApiAdminSponsorDealRow) => r.unread > 0 || r.stage === "CHANGES_REQUESTED" || r.stage === "APPLICATION_PENDING" || r.overdueCount > 0;

  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return rows
      .filter((r) =>
        filter === "ALL"
          ? true
          : filter === "ACTION"
            ? needsAction(r)
            : filter === "UNREAD"
              ? r.unread > 0
              : r.stage === filter,
      )
      .filter((r) => !text || [r.brandName, r.contact.fullName, r.contact.email, r.industry, r.lastMessageBody].some((v) => v?.toLowerCase().includes(text)))
      .sort((a, b) => b.unread - a.unread || (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));
  }, [rows, q, filter]);

  const counts = useMemo(
    () => ({
      ACTION: rows.filter(needsAction).length,
      UNREAD: rows.filter((r) => r.unread > 0).length,
    }),
    [rows],
  );

  const FILTERS: Array<[Filter, string]> = [
    ["ALL", `All (${rows.length})`],
    ["UNREAD", `Unread (${counts.UNREAD})`],
    ["ACTION", `Needs action (${counts.ACTION})`],
    ["TERMS_SENT", "Terms sent"],
    ["AGREED", "Agreed"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label="Filter deals" className="flex flex-wrap items-center gap-2">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                filter === key ? "border-brand-red bg-brand-red-light text-brand-red-dark" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="relative w-full md:w-72 md:shrink-0">
          <LuSearch aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" />
          <label htmlFor="deal-search" className="sr-only">
            Search sponsors
          </label>
          <TextInput id="deal-search" className="pl-9" placeholder="Search brand, contact or message" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={LuHandshake} title="No sponsors here" description="Sponsors appear once they apply from the website." />
      ) : (
        <ul className="divide-y divide-charcoal-200 rounded-xl border border-charcoal-200 bg-white">
          {shown.map((r) => {
            const app = APPLICATION_STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
            const stage = STAGE[r.stage];
            const hasUnread = r.unread > 0;
            const senderLabel =
              r.lastMessageAuthorType === "SPONSOR" ? r.brandName : r.lastMessageAuthorType === "STAFF" ? "You" : r.lastMessageAuthorType === "SYSTEM" ? "System" : "";
            return (
              <li key={r.id}>
                <Link
                  href={`/admin/sponsor-deals/${r.id}`}
                  className={`flex flex-col gap-3 p-4 transition hover:bg-surface-soft lg:flex-row lg:items-center lg:justify-between ${
                    hasUnread ? "bg-brand-red-light/25" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-charcoal-900">
                      {r.brandName}
                      <Badge tone={app.tone}>{app.label}</Badge>
                      <Badge tone={stage.tone}>{stage.label}</Badge>
                      {r.overdueCount ? <Badge tone="error">{r.overdueCount} overdue</Badge> : null}
                    </p>
                    <p className="text-xs text-charcoal-500">
                      {r.contact.fullName} · {r.contact.email} · {r.industry}
                    </p>
                    <p className={`flex items-start gap-1.5 text-xs ${hasUnread ? "font-semibold text-charcoal-900" : "text-charcoal-600"}`}>
                      <LuMessageSquare className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${hasUnread ? "text-brand-red" : "text-charcoal-400"}`} aria-hidden />
                      <span className="min-w-0 truncate">
                        {r.lastMessageBody ? (
                          <>
                            {senderLabel ? `${senderLabel}: ` : ""}&ldquo;{r.lastMessageBody}&rdquo; · {when(r.lastMessageAt)}
                          </>
                        ) : (
                          "No messages yet — click Messages to start a conversation"
                        )}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm">
                    <span className="text-xs text-charcoal-700 sm:text-sm">
                      Agreed {inr(r.agreedInr)}
                      {r.agreedTier ? ` (${r.agreedTier})` : ""} · paid {inr(r.paidInr)}
                      {r.requestedInr ? ` · to pay ${inr(r.requestedInr)}` : ""}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-btn border px-3 py-1.5 text-xs font-semibold transition ${
                        hasUnread
                          ? "border-brand-red bg-brand-red text-white"
                          : "border-charcoal-300 bg-white text-charcoal-800"
                      }`}
                    >
                      <LuMessageSquare className="h-3.5 w-3.5" aria-hidden />
                      <span>Messages</span>
                      {hasUnread ? (
                        <span className="rounded-full bg-white px-1.5 text-[11px] font-bold leading-4 text-brand-red tabular-nums">
                          {r.unread}
                        </span>
                      ) : r.messageCount ? (
                        <span className="text-[11px] font-normal text-charcoal-500 tabular-nums">({r.messageCount})</span>
                      ) : null}
                    </span>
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
