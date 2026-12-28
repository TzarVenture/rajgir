"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuArrowRight, LuCheck, LuCircleCheck, LuFileCheck, LuMessageSquare, LuUndo2 } from "react-icons/lu";
import { acceptSponsorTermsAction, requestSponsorTermsChangesAction, withdrawSponsorTermsAction } from "@/app/actions/sponsorDeals";
import { Badge, Button, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiSponsorTerms } from "@/lib/api";
import { TERMS_STATUS, inr, when } from "./labels";

const STEPS = [
  { key: "draft", label: "1. Draft & send", hint: "Admin sets tier, fee & deliverables" },
  { key: "review", label: "2. Sponsor review", hint: "Accept or request changes" },
  { key: "agreed", label: "3. Signed & locked", hint: "Creates checklist automatically" },
  { key: "fulfill", label: "4. Pay & deliver", hint: "Track invoices & race-day assets" },
] as const;

/** Visual 4-step sponsorship agreement lifecycle indicator for both Admin and Sponsor. */
export function TermsLifecycle({ terms }: { terms: ApiSponsorTerms[] }) {
  const hasAccepted = terms.some((t) => t.status === "ACCEPTED");
  const hasSent = terms.some((t) => t.status === "SENT");
  const hasChanges = terms.some((t) => t.status === "CHANGES_REQUESTED");
  const currentStep = hasAccepted ? 3 : hasSent || hasChanges ? 1 : 0;

  return (
    <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Agreement progress">
      {STEPS.map((step, i) => {
        const done = hasAccepted ? i <= 2 : i < currentStep;
        const active = hasAccepted ? i === 3 : i === currentStep;
        return (
          <li
            key={step.key}
            className={`rounded-xl border px-3.5 py-3 text-sm transition ${
              done
                ? "border-emerald-200 bg-emerald-50/70"
                : active
                  ? "border-brand-red/40 bg-brand-red-light/40"
                  : "border-charcoal-200 bg-white"
            }`}
          >
            <p className={`flex items-center gap-1.5 text-xs font-bold ${done ? "text-emerald-800" : active ? "text-brand-red-dark" : "text-charcoal-500"}`}>
              {done ? <LuCircleCheck className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <LuFileCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              {step.label}
            </p>
            <p className="mt-0.5 text-xs text-charcoal-600">{step.hint}</p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Every terms version, newest first. Versions are never edited: a change is a new version. The sponsor accepts or asks
 * for changes on the open one; staff can withdraw a version the sponsor has not answered yet.
 */
export function TermsHistory({ terms, viewer }: { terms: ApiSponsorTerms[]; viewer: "sponsor" | "staff" }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<{ kind: "accept" | "changes"; terms: ApiSponsorTerms } | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<ApiSponsorTerms | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const open = terms.find((t) => t.status === "SENT");

  const submit = async () => {
    if (!dialog) return;
    if (dialog.kind === "changes" && note.trim().length < 5) {
      return setNotice({ tone: "error", text: "Tell the organisers what should change (at least a few words)." });
    }
    setBusy(true);
    const res =
      dialog.kind === "accept"
        ? await acceptSponsorTermsAction(dialog.terms.id, note)
        : await requestSponsorTermsChangesAction(dialog.terms.id, note.trim());
    setBusy(false);
    if (!res.success) {
      setNotice({ tone: "error", text: res.error ?? "Something went wrong." });
      setDialog(null);
      router.refresh();
      return;
    }
    setNotice({
      tone: "success",
      text:
        dialog.kind === "accept"
          ? `You accepted version ${dialog.terms.version}. Your full payment of ${inr(dialog.terms.amountInr)} is now ready in Payments, and each inclusion is on your Checklist.`
          : "Your change request was sent to the organisers.",
    });
    setDialog(null);
    setNote("");
    router.refresh();
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setBusy(true);
    const res = await withdrawSponsorTermsAction(withdrawTarget.id);
    setBusy(false);
    setNotice(res.success ? { tone: "success", text: `Version ${withdrawTarget.version} withdrawn.` } : { tone: "error", text: res.error ?? "Could not withdraw." });
    setWithdrawTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <TermsLifecycle terms={terms} />

      {notice ? (
        <Notice tone={notice.tone} title={notice.tone === "success" ? "Done" : "Not saved"}>
          {notice.text}
        </Notice>
      ) : null}

      {terms.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-200 bg-white px-4 py-8 text-center text-sm text-charcoal-500">
          {viewer === "sponsor"
            ? "No terms sent yet. Once the organisers send an offer, you can review, accept, or request changes right here."
            : "No terms sent yet. Use a tier preset above or write custom inclusions to send version 1."}
        </p>
      ) : null}

      <ol className="space-y-3">
        {terms.map((t) => {
          const s = TERMS_STATUS[t.status] ?? { label: t.status, tone: "neutral" as const };
          const isOpen = open?.id === t.id;
          const lines = t.inclusions
            .split(/\r?\n/)
            .map((l) => l.replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean);
          return (
            <li
              key={t.id}
              className={`rounded-xl border p-4 sm:p-5 ${
                isOpen ? "border-brand-red/40 bg-white shadow-sm" : t.status === "ACCEPTED" ? "border-emerald-200 bg-emerald-50/20" : "border-charcoal-200 bg-surface-soft"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Version {t.version}</p>
                  <p className="text-lg font-bold text-charcoal-900">
                    {t.tier} · {inr(t.amountInr)}
                  </p>
                </div>
                <Badge tone={s.tone}>{s.label}</Badge>
              </div>

              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Included deliverables</p>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {lines.map((line, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-charcoal-800">
                      <LuCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {t.paymentTerms ? (
                <p className="mt-3 rounded-lg bg-white/80 px-3 py-2 text-sm text-charcoal-700 border border-charcoal-200/70">
                  <span className="font-semibold text-charcoal-900">Payment schedule:</span> {t.paymentTerms}
                </p>
              ) : null}

              <p className="mt-3 text-xs text-charcoal-500">
                Sent {when(t.sentAt)}
                {t.respondedAt ? ` · answered ${when(t.respondedAt)}` : ""}
              </p>
              {t.responseNote ? (
                <p className="mt-1.5 rounded-lg border-l-4 border-charcoal-300 bg-white px-3 py-2 text-sm text-charcoal-700">
                  <span className="font-semibold">Sponsor note:</span> {t.responseNote}
                </p>
              ) : null}

              {t.status === "ACCEPTED" && viewer === "sponsor" ? (
                <div className="mt-4">
                  <Link
                    href="/dashboard/sponsor/payments"
                    className="inline-flex items-center gap-1.5 rounded-btn bg-charcoal-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-brand-red"
                  >
                    Go to Payments <LuArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              ) : null}
              {isOpen && viewer === "sponsor" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" icon={LuCheck} onClick={() => (setNote(""), setDialog({ kind: "accept", terms: t }))}>
                    Accept version {t.version}
                  </Button>
                  <Button type="button" variant="secondary" icon={LuMessageSquare} onClick={() => (setNote(""), setDialog({ kind: "changes", terms: t }))}>
                    Request changes
                  </Button>
                </div>
              ) : null}
              {isOpen && viewer === "staff" ? (
                <div className="mt-4">
                  <Button type="button" size="sm" variant="secondary" icon={LuUndo2} onClick={() => setWithdrawTarget(t)}>
                    Withdraw version {t.version}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Modal
        open={dialog !== null}
        onClose={() => (busy ? undefined : setDialog(null))}
        title={dialog?.kind === "accept" ? `Accept terms version ${dialog?.terms.version}` : "Request changes"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submit()} loading={busy} disabled={busy}>
              {dialog?.kind === "accept" ? "Accept & lock terms" : "Send request"}
            </Button>
          </div>
        }
      >
        {dialog ? (
          <div className="space-y-3 text-sm">
            <p className="text-charcoal-700">
              {dialog.kind === "accept"
                ? `You are agreeing to ${dialog.terms.tier} for ${inr(dialog.terms.amountInr)}. Your acceptance is recorded with your name and timestamp, and each included item is added to your Deliverables Checklist.`
                : "Explain what you would like adjusted (tier, amount, deliverables, or payment schedule). The organisers will review and send a new version."}
            </p>
            <label htmlFor="terms-note" className="block font-semibold text-charcoal-800">
              {dialog.kind === "accept" ? "Note (optional)" : "What should change?"}
            </label>
            <Textarea id="terms-note" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={withdrawTarget !== null}
        onClose={() => (busy ? undefined : setWithdrawTarget(null))}
        title={`Withdraw terms version ${withdrawTarget?.version}?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWithdrawTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void confirmWithdraw()} loading={busy} disabled={busy}>
              Withdraw
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          This withdraws version {withdrawTarget?.version} before the sponsor responds. You can send a new version anytime.
        </p>
      </Modal>
    </div>
  );
}
