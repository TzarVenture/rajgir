"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuMessageSquare, LuUndo2 } from "react-icons/lu";
import { acceptSponsorTermsAction, requestSponsorTermsChangesAction, withdrawSponsorTermsAction } from "@/app/actions/sponsorDeals";
import { Badge, Button, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiSponsorTerms } from "@/lib/api";
import { TERMS_STATUS, inr, when } from "./labels";

/**
 * Every terms version, newest first. Versions are never edited: a change is a new version. The sponsor accepts or asks
 * for changes on the open one; staff can withdraw a version the sponsor has not answered yet.
 */
export function TermsHistory({ terms, viewer }: { terms: ApiSponsorTerms[]; viewer: "sponsor" | "staff" }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<{ kind: "accept" | "changes"; terms: ApiSponsorTerms } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const open = terms.find((t) => t.status === "SENT");

  const submit = async () => {
    if (!dialog) return;
    if (dialog.kind === "changes" && note.trim().length < 5) return setNotice({ tone: "error", text: "Tell the organisers what should change (at least a few words)." });
    setBusy(true);
    const res = dialog.kind === "accept" ? await acceptSponsorTermsAction(dialog.terms.id, note) : await requestSponsorTermsChangesAction(dialog.terms.id, note.trim());
    setBusy(false);
    if (!res.success) {
      setNotice({ tone: "error", text: res.error ?? "Something went wrong." });
      setDialog(null);
      router.refresh();
      return;
    }
    setNotice({
      tone: "success",
      text: dialog.kind === "accept" ? `You accepted version ${dialog.terms.version}. The organisers have been told.` : "Your request was sent to the organisers.",
    });
    setDialog(null);
    setNote("");
    router.refresh();
  };

  const withdraw = async (t: ApiSponsorTerms) => {
    if (!window.confirm(`Withdraw terms version ${t.version}? The sponsor will be told.`)) return;
    const res = await withdrawSponsorTermsAction(t.id);
    setNotice(res.success ? { tone: "success", text: `Version ${t.version} withdrawn.` } : { tone: "error", text: res.error ?? "Could not withdraw." });
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone={notice.tone} title={notice.tone === "success" ? "Done" : "Not saved"}>
          {notice.text}
        </Notice>
      ) : null}
      {terms.length === 0 ? (
        <p className="text-sm text-charcoal-500">{viewer === "sponsor" ? "No terms yet. The organisers will send them here." : "No terms sent yet."}</p>
      ) : null}
      <ol className="space-y-3">
        {terms.map((t) => {
          const s = TERMS_STATUS[t.status] ?? { label: t.status, tone: "neutral" as const };
          const isOpen = open?.id === t.id;
          return (
            <li key={t.id} className={`rounded-xl border p-4 ${isOpen ? "border-brand-red/40 bg-white shadow-sm" : t.status === "ACCEPTED" ? "border-[#BBF7D0] bg-white" : "border-charcoal-200 bg-surface-soft"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Version {t.version}</p>
                  <p className="text-lg font-semibold text-charcoal-900">
                    {t.tier} · {inr(t.amountInr)}
                  </p>
                </div>
                <Badge tone={s.tone}>{s.label}</Badge>
              </div>
              <p className="mt-3 text-xs font-semibold text-charcoal-500">Included</p>
              <p className="whitespace-pre-wrap text-sm text-charcoal-800">{t.inclusions}</p>
              {t.paymentTerms ? (
                <p className="mt-2 text-sm text-charcoal-700">
                  <span className="font-semibold">Payment terms:</span> {t.paymentTerms}
                </p>
              ) : null}
              <p className="mt-2 text-xs text-charcoal-500">
                Sent {when(t.sentAt)}
                {t.respondedAt ? ` · answered ${when(t.respondedAt)}` : ""}
              </p>
              {t.responseNote ? <p className="mt-1 text-sm text-charcoal-700">Sponsor note: {t.responseNote}</p> : null}
              {isOpen && viewer === "sponsor" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" icon={LuCheck} onClick={() => (setNote(""), setDialog({ kind: "accept", terms: t }))}>
                    Accept version {t.version}
                  </Button>
                  <Button type="button" variant="secondary" icon={LuMessageSquare} onClick={() => (setNote(""), setDialog({ kind: "changes", terms: t }))}>
                    Ask for changes
                  </Button>
                </div>
              ) : null}
              {isOpen && viewer === "staff" ? (
                <div className="mt-3">
                  <Button type="button" size="sm" variant="secondary" icon={LuUndo2} onClick={() => void withdraw(t)}>
                    Withdraw
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Modal
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog?.kind === "accept" ? `Accept terms version ${dialog?.terms.version}` : "Ask for changes"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submit()} loading={busy} disabled={busy}>
              {dialog?.kind === "accept" ? "Accept terms" : "Send request"}
            </Button>
          </div>
        }
      >
        {dialog ? (
          <div className="space-y-3 text-sm">
            <p>
              {dialog.kind === "accept"
                ? `You are agreeing to ${dialog.terms.tier} for ${inr(dialog.terms.amountInr)} with the items listed. This is recorded with your name and the time.`
                : "Explain what you would like changed. The organisers will reply and can send a new version."}
            </p>
            <label htmlFor="terms-note" className="font-semibold text-charcoal-800">
              {dialog.kind === "accept" ? "Note (optional)" : "What should change?"}
            </label>
            <Textarea id="terms-note" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
