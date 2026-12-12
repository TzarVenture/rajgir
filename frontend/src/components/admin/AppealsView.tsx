"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LuArrowRight, LuClock, LuMail, LuPhone, LuSearch } from "react-icons/lu";
import { reviewAppealAction, type AppealDecision } from "@/app/actions/adminAppeals";
import { Badge, Button, Modal, Notice, type BadgeTone } from "@/components/ui";
import { APPEAL_KINDS, APPEAL_META, type AppealKind, type AppealRow, type AppealStatus } from "@/lib/admin/appeals";
import type { ApiAppealsSummary } from "@/lib/api";
import { formatDateTime, matches } from "./shared";

type View = AppealKind | "all";

const COUNT_KEY: Record<AppealKind, keyof ApiAppealsSummary> = {
  profiles: "profiles",
  "runner-limit": "runnerLimit",
  "community-limit": "communityLimit",
  "member-limit": "memberLimit",
  "late-entry": "lateEntry",
};

const STATUS_TONE: Record<AppealStatus, BadgeTone> = { PENDING: "warning", APPROVED: "success", REJECTED: "error", USED: "info" };
const STATUS_TEXT: Record<AppealStatus, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Rejected", USED: "Used" };

const viewHref = (v: View, status: "pending" | "all" = "pending") => `/admin/appeals${v === "all" ? "" : `/${v}`}${status === "all" ? "?status=all" : ""}`;

function waiting(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day" : `${days} days`;
}

interface Props {
  view: View;
  rows: AppealRow[];
  status: "pending" | "all";
  counts: ApiAppealsSummary | null;
  error: string | null;
}

/**
 * The admin Appeals section: one inbox for every request that waits on the organisers. The overview lists
 * every open item across queues; each queue page adds decided items and the numbers that come with it.
 */
export function AppealsView({ view, rows, status, counts, error }: Props) {
  const [q, setQ] = useState("");
  const [deciding, setDeciding] = useState<{ row: AppealRow; decision: "approve" | "reject" } | null>(null);
  const shown = rows.filter((r) => matches(q, r.title, r.applicant, r.contact?.name, r.contact?.email, r.reason));
  const meta = view === "all" ? null : APPEAL_META[view];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{meta ? meta.label : "Appeals"}</h1>
        <p className="mt-1 max-w-3xl text-sm text-charcoal-600">
          {meta ? meta.description : "Everything teams, schools, companies and runners are waiting on you for, oldest first. Open a queue to see decided items too."}
        </p>
      </div>

      <nav aria-label="Appeal queues" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {(["all", ...APPEAL_KINDS] as View[]).map((v) => {
          const n = counts ? (v === "all" ? counts.total : counts[COUNT_KEY[v]]) : null;
          const active = v === view;
          return (
            <Link
              key={v}
              href={viewHref(v)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
              }`}
            >
              {v === "all" ? "All" : APPEAL_META[v].short}
              {n ? <span className={`rounded-full px-1.5 text-xs leading-5 ${active ? "bg-white text-charcoal-900" : "bg-brand-red text-white"}`}>{n}</span> : null}
            </Link>
          );
        })}
      </nav>

      {view === "all" && counts ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {APPEAL_KINDS.map((k) => (
            <li key={k}>
              <Link href={viewHref(k)} className="group flex h-full flex-col rounded-xl border border-charcoal-200 bg-white p-4 transition hover:border-charcoal-400 hover:shadow-sm">
                <span className="text-sm font-semibold text-charcoal-700">{APPEAL_META[k].label}</span>
                <span className={`mt-1 font-barlow text-3xl font-bold tabular-nums ${counts[COUNT_KEY[k]] > 0 ? "text-brand-red-dark" : "text-charcoal-400"}`}>{counts[COUNT_KEY[k]]}</span>
                <span className="text-xs text-charcoal-500">waiting</span>
                <span className="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-charcoal-700 group-hover:text-charcoal-900">
                  Open queue <LuArrowRight className="h-3.5 w-3.5" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {view === "all" ? (
          <h2 className="text-base font-bold text-charcoal-900">Waiting for a decision ({rows.length})</h2>
        ) : (
          <div role="group" aria-label="Show" className="inline-flex w-full rounded-lg border border-charcoal-200 bg-white p-1 sm:w-auto">
            {(["pending", "all"] as const).map((s) => (
              <Link
                key={s}
                href={viewHref(view, s)}
                aria-current={s === status ? "page" : undefined}
                className={`flex-1 rounded-md px-3 py-1.5 text-center text-sm font-semibold sm:flex-none ${s === status ? "bg-charcoal-900 text-white" : "text-charcoal-600 hover:bg-charcoal-100"}`}
              >
                {s === "pending" ? "Waiting" : "All, with decisions"}
              </Link>
            ))}
          </div>
        )}
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search appeals</span>
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email or reason"
            className="h-10 w-full rounded-lg border border-charcoal-300 bg-white pl-9 pr-3 text-sm"
          />
        </label>
      </div>

      {error ? <Notice tone="warning">{error}</Notice> : null}

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-200 bg-white px-4 py-10 text-center text-sm text-charcoal-500">
          {q ? "Nothing matches your search." : status === "pending" ? "Nothing is waiting. All caught up." : "No appeals yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((row) => (
            <li key={row.key}>
              <AppealCard row={row} showKind={view === "all"} onDecide={(decision) => setDeciding({ row, decision })} />
            </li>
          ))}
        </ul>
      )}

      {deciding ? <DecisionDialog row={deciding.row} decision={deciding.decision} onClose={() => setDeciding(null)} /> : null}
    </div>
  );
}

function AppealCard({ row, showKind, onDecide }: { row: AppealRow; showKind: boolean; onDecide: (d: "approve" | "reject") => void }) {
  const unit = APPEAL_META[row.kind].unit;
  const wait = row.status === "PENDING" ? waiting(row.submittedAt) : null;
  return (
    <article className="rounded-xl border border-charcoal-200 bg-white p-4 sm:p-5 lg:grid lg:grid-cols-[minmax(0,1fr)_200px_auto] lg:items-start lg:gap-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="mr-1 text-base font-bold text-charcoal-900">{row.title}</h3>
          <Badge tone="neutral">{row.applicant}</Badge>
          {showKind ? <Badge tone="info">{APPEAL_META[row.kind].short}</Badge> : null}
          <Badge tone={STATUS_TONE[row.status]}>{STATUS_TEXT[row.status]}</Badge>
        </div>
        {row.contact ? (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-charcoal-600">
            <span className="font-semibold text-charcoal-800">{row.contact.name}</span>
            <a href={`mailto:${row.contact.email}`} className="inline-flex items-center gap-1 hover:underline">
              <LuMail className="h-3.5 w-3.5" aria-hidden /> {row.contact.email}
            </a>
            {row.contact.phone ? (
              <span className="inline-flex items-center gap-1">
                <LuPhone className="h-3.5 w-3.5" aria-hidden /> {row.contact.phone}
              </span>
            ) : null}
          </p>
        ) : null}
        {row.reason ? <blockquote className="mt-3 rounded-lg border-l-4 border-charcoal-200 bg-charcoal-50 px-3 py-2 text-sm text-charcoal-700">{row.reason}</blockquote> : null}
        {row.details.length ? (
          <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {row.details.map(([k, v]) => (
              <div key={k} className="flex gap-1">
                <dt className="text-charcoal-500">{k}:</dt>
                <dd className="font-medium text-charcoal-800">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {row.note ? <p className="mt-2 text-xs text-charcoal-600">Decision note: {row.note}</p> : null}
      </div>

      <div className="mt-3 text-sm lg:mt-0">
        {row.current !== undefined ? (
          <p className="tabular-nums text-charcoal-900">
            <span className="text-charcoal-500">{row.current}</span>
            <LuArrowRight className="mx-1.5 inline h-4 w-4 text-charcoal-400" aria-hidden />
            <span className="text-lg font-bold">{row.requested ?? "-"}</span> <span className="text-xs text-charcoal-500">{unit}</span>
          </p>
        ) : null}
        {row.used !== undefined && row.current !== undefined ? (
          <p className="text-xs text-charcoal-500">
            Using {row.used} of {row.current}
          </p>
        ) : null}
        <p className="mt-1 inline-flex items-center gap-1 text-xs text-charcoal-500">
          <LuClock className="h-3.5 w-3.5" aria-hidden />
          {row.submittedAt ? formatDateTime(row.submittedAt) : "Date not recorded"}
          {wait ? ` · waiting ${wait}` : ""}
        </p>
      </div>

      {row.status === "PENDING" ? (
        <div className="mt-4 flex gap-2 lg:mt-0 lg:flex-col">
          <Button size="md" className="flex-1 lg:flex-none" onClick={() => onDecide("approve")}>
            Approve
          </Button>
          <Button size="md" variant="secondary" className="flex-1 lg:flex-none" onClick={() => onDecide("reject")}>
            Reject
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function DecisionDialog({ row, decision, onClose }: { row: AppealRow; decision: "approve" | "reject"; onClose: () => void }) {
  const router = useRouter();
  const approve = decision === "approve";
  const unit = APPEAL_META[row.kind].unit;
  const [amount, setAmount] = useState(String(row.requested ?? row.amount?.min ?? ""));
  const [hours, setHours] = useState("48");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function confirm() {
    setError(null);
    let n: number | undefined;
    if (approve && row.amount) {
      n = Number.parseInt(amount, 10);
      if (!Number.isInteger(n) || n < row.amount.min || n > row.amount.max) return setError(`Enter a number from ${row.amount.min} to ${row.amount.max}.`);
    }
    const t = row.target;
    const d: AppealDecision =
      t.kind === "profile"
        ? { ...t, decision }
        : t.kind === "runner-limit"
          ? { ...t, decision, amount: n }
          : t.kind === "late-entry"
            ? { ...t, decision, hours: Number(hours), note }
            : { ...t, decision, amount: n, note };
    startTransition(async () => {
      const res = await reviewAppealAction(d);
      if (!res.success) return setError(res.error ?? "Could not save the decision.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={`${approve ? "Approve" : "Reject"}: ${row.title}`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="md" onClick={confirm} disabled={busy}>
            {busy ? "Saving..." : approve ? "Approve" : "Reject"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm text-charcoal-700">
        <p>
          {row.kind === "profiles"
            ? approve
              ? "The organisation can sign in, register runners and start communities."
              : "The application is rejected and the account cannot sign in until it is approved."
            : row.kind === "late-entry"
              ? approve
                ? "The runner gets a personal window to register for this race."
                : "The runner stays out of this race. They can appeal again."
              : approve
                ? `The limit goes from ${row.current} to the number below.`
                : `The limit stays at ${row.current}. They can ask again.`}
        </p>
        {approve && row.amount ? (
          <label className="block">
            <span className="mb-1 block font-semibold text-charcoal-900">New limit ({unit})</span>
            <input
              type="number"
              inputMode="numeric"
              min={row.amount.min}
              max={row.amount.max}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-10 w-40 rounded-lg border border-charcoal-300 px-3"
            />
            <span className="mt-1 block text-xs text-charcoal-500">They asked for {row.requested ?? "-"}. You can approve a different number.</span>
          </label>
        ) : null}
        {approve && row.kind === "late-entry" ? (
          <label className="block">
            <span className="mb-1 block font-semibold text-charcoal-900">Window to register</span>
            <select value={hours} onChange={(e) => setHours(e.target.value)} className="h-10 rounded-lg border border-charcoal-300 bg-white px-3">
              <option value="24">24 hours</option>
              <option value="48">48 hours</option>
              <option value="72">3 days</option>
              <option value="168">7 days</option>
            </select>
          </label>
        ) : null}
        {row.allowsNote ? (
          <label className="block">
            <span className="mb-1 block font-semibold text-charcoal-900">Note to the applicant (optional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 300))}
              rows={3}
              maxLength={300}
              placeholder={approve ? "For example: approved for this season." : "For example: please share how many runners will use it."}
              className="w-full rounded-lg border border-charcoal-300 px-3 py-2"
            />
            <span className="mt-0.5 block text-right text-xs text-charcoal-400">{note.length}/300</span>
          </label>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </Modal>
  );
}
