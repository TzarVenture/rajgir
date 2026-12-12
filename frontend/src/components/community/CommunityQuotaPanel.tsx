"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LuLayers } from "react-icons/lu";
import { communityQuotaAppealAction } from "@/app/actions/community";
import type { ApiCommunityQuota } from "@/lib/api";
import { Alert, Field, SeatBar, field, formatDate, primary, secondary, textarea } from "@/components/community/ui";

/** The most communities an admin can allow one organiser (matches the API). */
const MAX_COMMUNITIES = 50;

/**
 * How many communities the organiser runs out of their limit (5 unless raised), and their request for more:
 * ask, change or withdraw an open request, and read the organisers' answer.
 */
export default function CommunityQuotaPanel({ quota }: { quota: ApiCommunityQuota }) {
  const router = useRouter();
  const appeal = quota.appeal;
  const pending = appeal.status === "PENDING";
  const atLimit = quota.remaining === 0;
  const [mode, setMode] = useState<"view" | "create" | "update">("view");
  const [requested, setRequested] = useState(String(appeal.requested ?? Math.min(quota.max + 3, MAX_COMMUNITIES)));
  const [reason, setReason] = useState(pending ? (appeal.reason ?? "") : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function open(next: "create" | "update") {
    setError(null);
    setRequested(String(next === "update" ? (appeal.requested ?? quota.max + 1) : Math.min(quota.max + 3, MAX_COMMUNITIES)));
    setReason(next === "update" ? (appeal.reason ?? "") : "");
    setMode(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "view") return;
    const n = Number.parseInt(requested, 10);
    if (!Number.isInteger(n) || n <= quota.max) return setError(`Ask for more than your current limit of ${quota.max}.`);
    if (n > MAX_COMMUNITIES) return setError(`You can ask for at most ${MAX_COMMUNITIES} communities.`);
    if (reason.trim().length < 10) return setError("Explain why you need more communities in 10 to 500 characters.");
    setError(null);
    startTransition(async () => {
      const res = await communityQuotaAppealAction(mode, { requested: n, reason: reason.trim() });
      if (!res.success) return setError(res.error ?? "Could not send your request.");
      setMode("view");
      router.refresh();
    });
  }

  function withdraw() {
    if (!window.confirm("Withdraw your request for more communities?")) return;
    setError(null);
    startTransition(async () => {
      const res = await communityQuotaAppealAction("withdraw");
      if (!res.success) return setError(res.error ?? "Could not withdraw your request.");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="quota-title" className={`rounded-xl border bg-white p-4 sm:p-6 ${atLimit ? "border-[#F5D48A]" : "border-[var(--rd-line)]"}`}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--rd-accent)]/10 text-[var(--rd-accent-dark)]">
          <LuLayers className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="quota-title" className="text-[16px] font-semibold">
            {atLimit ? "You have reached your community limit" : "Your communities"}
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">
            You run {quota.used} of {quota.max} communities{atLimit ? ". Delete one or ask the organisers for more." : `; you can create ${quota.remaining} more.`}
          </p>
          <div className="mt-3 max-w-md">
            <SeatBar used={quota.used} max={quota.max} />
          </div>
        </div>
      </div>

      {appeal.status !== "NONE" && mode === "view" ? (
        <div className="mt-4 space-y-2">
          <Alert tone={appeal.status === "REJECTED" ? "bad" : appeal.status === "APPROVED" ? "good" : "warn"}>
            {appeal.status === "PENDING"
              ? `You asked to run ${appeal.requested} communities${appeal.submittedAt ? ` on ${formatDate(appeal.submittedAt)}` : ""}. The organisers will reply soon.`
              : appeal.status === "APPROVED"
                ? `Your request was approved${appeal.decidedAt ? ` on ${formatDate(appeal.decidedAt)}` : ""}. Your limit is now ${quota.max}.`
                : `Your request for ${appeal.requested} communities was declined. You can ask again with more detail.`}
            {appeal.note ? <span className="mt-1 block">Note from the organisers: {appeal.note}</span> : null}
          </Alert>
          {pending && appeal.reason ? <p className="text-[13px] text-[var(--rd-text)]">Your reason: {appeal.reason}</p> : null}
        </div>
      ) : null}

      {error && mode === "view" ? (
        <div className="mt-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      ) : null}

      {mode !== "view" ? (
        <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
          <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
            <Field label="Communities you need" hint={`More than ${quota.max}, at most ${MAX_COMMUNITIES}.`}>
              <input type="number" inputMode="numeric" min={quota.max + 1} max={MAX_COMMUNITIES} value={requested} onChange={(e) => setRequested(e.target.value)} required className={field} />
            </Field>
            <Field label="Why do you need more?" count={reason.length} max={500}>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, 500))}
                required
                minLength={10}
                maxLength={500}
                rows={3}
                placeholder="For example: one community for each of our 8 school houses."
                className={textarea}
              />
            </Field>
          </div>
          {error ? <Alert tone="bad">{error}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setMode("view")} disabled={busy} className={secondary}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={primary}>
              {busy ? "Saving..." : mode === "update" ? "Save changes" : "Send request"}
            </button>
          </div>
        </form>
      ) : quota.max >= MAX_COMMUNITIES ? (
        <p className="mt-4 text-[13px] text-[var(--rd-mute)]">You already have the highest limit ({MAX_COMMUNITIES}).</p>
      ) : (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {pending ? (
            <>
              <button type="button" onClick={() => open("update")} disabled={busy} className={secondary}>
                Edit request
              </button>
              <button type="button" onClick={withdraw} disabled={busy} className={secondary}>
                {busy ? "Withdrawing..." : "Withdraw request"}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => open("create")} className={atLimit ? primary : secondary}>
              Ask for more communities
            </button>
          )}
        </div>
      )}
    </section>
  );
}
