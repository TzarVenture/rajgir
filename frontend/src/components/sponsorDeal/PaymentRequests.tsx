"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuBan, LuCreditCard, LuPencil } from "react-icons/lu";
import { cancelSponsorPaymentAction, confirmSponsorPaymentAction, startSponsorPaymentAction, updateSponsorPaymentAction } from "@/app/actions/sponsorDeals";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminSponsorPayment, ApiSponsorPayment } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import { loadRazorpayCheckout } from "@/lib/razorpayCheckout";
import { day, inr, paymentBadge, when } from "./labels";

type Row = ApiSponsorPayment & Partial<Pick<ApiAdminSponsorPayment, "sponsor">>;
type NoticeState = { tone: "success" | "warning" | "error"; title: string; text: string } | null;

/**
 * Payment requests the organisers released. The sponsor pays an open one through Razorpay (the amount always comes
 * from the server); staff edit or cancel a request until it is paid. A paid request is final.
 */
export function PaymentRequests({ payments, viewer, showSponsor = false }: { payments: Row[]; viewer: "sponsor" | "staff"; showSponsor?: boolean }) {
  const router = useRouter();
  const [notice, setNotice] = useState<NoticeState>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const busy = useRef(false);
  const [edit, setEdit] = useState<{ row: Row; title: string; amount: string; due: string; note: string } | null>(null);
  const [cancel, setCancel] = useState<{ row: Row; reason: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    busy.current = false;
    setPayingId(null);
  };

  const pay = async (p: Row) => {
    if (busy.current) return;
    busy.current = true;
    setNotice(null);
    setPayingId(p.id);
    try {
      const started = await startSponsorPaymentAction(p.id);
      if (!started.success || !started.data) {
        setNotice({ tone: "error", title: "Payment could not start", text: started.error ?? "Please try again." });
        reset();
        router.refresh();
        return;
      }
      if (!(await loadRazorpayCheckout()) || !window.Razorpay) {
        setNotice({ tone: "error", title: "Checkout could not open", text: "Check your connection or ad blocker and try again." });
        reset();
        return;
      }
      const order = started.data;
      const rzp = new window.Razorpay(
        buildCheckoutOptions(
          { ...order, registrationNumber: `Sponsorship ${order.reference}` },
          {
            onSuccess: async (response) => {
              const confirmed = await confirmSponsorPaymentAction(response);
              reset();
              if (!confirmed.success || !confirmed.data) {
                setNotice({
                  tone: "warning",
                  title: "Payment received, confirmation pending",
                  text: `${confirmed.error ?? "We could not confirm it yet."} If money was deducted, it is confirmed automatically within a few minutes.`,
                });
              } else if (confirmed.data.status === "PAID") {
                setNotice({ tone: "success", title: "Payment completed", text: `${order.reference} is paid. Thank you.` });
              } else {
                setNotice({ tone: "warning", title: "Payment will be refunded", text: confirmed.data.message ?? "This payment could not be used and will be refunded." });
              }
              router.refresh();
            },
            onDismiss: reset,
          },
        ),
      );
      rzp.on("payment.failed", (evt) => {
        reset();
        setNotice({ tone: "error", title: "Payment failed", text: evt.error?.description ?? "Please try again." });
      });
      rzp.open();
    } catch {
      reset();
      setNotice({ tone: "error", title: "Payment could not start", text: "Please try again." });
    }
  };

  const saveEdit = async () => {
    if (!edit) return;
    const amount = Number(edit.amount);
    if (!edit.title.trim() || !Number.isInteger(amount) || amount < 1) return setNotice({ tone: "error", title: "Check the form", text: "Enter a title and a whole rupee amount." });
    setSaving(true);
    const res = await updateSponsorPaymentAction(edit.row.id, {
      title: edit.title.trim(),
      amountInr: amount,
      dueDate: edit.due,
      note: edit.note,
      version: edit.row.updatedAt,
    });
    setSaving(false);
    setEdit(null);
    setNotice(res.success ? { tone: "success", title: "Saved", text: "The sponsor has been told about the change." } : { tone: "error", title: "Not saved", text: res.error ?? "Please reload and try again." });
    router.refresh();
  };

  const saveCancel = async () => {
    if (!cancel) return;
    if (cancel.reason.trim().length < 3) return setNotice({ tone: "error", title: "Reason needed", text: "Tell the sponsor why the request is cancelled." });
    setSaving(true);
    const res = await cancelSponsorPaymentAction(cancel.row.id, cancel.reason.trim(), cancel.row.updatedAt);
    setSaving(false);
    setCancel(null);
    setNotice(res.success ? { tone: "success", title: "Cancelled", text: "The sponsor has been told." } : { tone: "error", title: "Not cancelled", text: res.error ?? "Please reload and try again." });
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}
      {payments.length === 0 ? (
        <p className="text-sm text-charcoal-500">{viewer === "sponsor" ? "Nothing to pay yet. When the organisers request a payment it appears here." : "No payment requests yet."}</p>
      ) : null}
      <ul className="space-y-3">
        {payments.map((p) => {
          const badge = paymentBadge(p);
          return (
            <li key={p.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">
                    {p.reference}
                    {showSponsor && p.sponsor ? (
                      <>
                        {" · "}
                        <Link href={`/admin/sponsor-deals/${p.sponsor.id}`} className="text-brand-red hover:underline">
                          {p.sponsor.brandName}
                        </Link>
                      </>
                    ) : null}
                  </p>
                  <p className="font-semibold text-charcoal-900">{p.title}</p>
                  <p className="text-2xl font-semibold text-charcoal-900">{inr(p.amountInr)}</p>
                  <p className="text-xs text-charcoal-500">
                    Requested {when(p.createdAt)}
                    {p.dueDate ? ` · due ${day(p.dueDate)}` : ""}
                  </p>
                  {p.note ? <p className="mt-1 text-sm text-charcoal-700">{p.note}</p> : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  {viewer === "sponsor" && p.status === "REQUESTED" ? (
                    <Button type="button" icon={LuCreditCard} onClick={() => void pay(p)} loading={payingId === p.id} disabled={payingId !== null}>
                      Pay {inr(p.amountInr)}
                    </Button>
                  ) : null}
                  {viewer === "staff" && p.status === "REQUESTED" ? (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuPencil}
                        onClick={() => setEdit({ row: p, title: p.title, amount: String(p.amountInr), due: p.dueDate ?? "", note: p.note ?? "" })}
                      >
                        Edit
                      </Button>
                      <Button type="button" size="sm" variant="secondary" icon={LuBan} onClick={() => setCancel({ row: p, reason: "" })}>
                        Cancel
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
              {p.status === "PAID" ? (
                <p className="mt-2 rounded-lg bg-[#F0FDF4] px-3 py-2 text-sm text-[#166534]">
                  Paid {when(p.paidAt)}
                  {p.method ? ` by ${p.method.toUpperCase()}` : ""}
                  {p.providerPaymentId ? ` · Payment ID ${p.providerPaymentId}` : ""}
                </p>
              ) : null}
              {p.status === "CANCELLED" ? (
                <p className="mt-2 text-sm text-charcoal-600">
                  Cancelled {when(p.cancelledAt)}
                  {p.cancelledReason ? `: ${p.cancelledReason}` : ""}
                </p>
              ) : null}
              {p.refundDue.length ? (
                <Notice tone="warning" title={viewer === "staff" ? "Refund needed" : "Refund on its way"}>
                  {p.refundDue.map((r) => `${inr(r.amountInr)}${r.paymentId ? ` (${r.paymentId})` : ""}: ${r.reason ?? "could not be used"}`).join(" · ")}
                  {viewer === "staff" ? " Refund it in Razorpay." : ""}
                </Notice>
              ) : null}
            </li>
          );
        })}
      </ul>

      <Modal
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={`Edit ${edit?.row.reference ?? ""}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEdit(null)}>
              Close
            </Button>
            <Button type="button" onClick={() => void saveEdit()} loading={saving} disabled={saving}>
              Save changes
            </Button>
          </div>
        }
      >
        {edit ? (
          <div className="space-y-3">
            <Field label="Title" htmlFor="pay-title">
              <TextInput id="pay-title" maxLength={160} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            </Field>
            <Field label="Amount (₹)" htmlFor="pay-amount" hint="If the sponsor is paying the old amount right now, that payment is refunded and they pay the new one.">
              <TextInput id="pay-amount" inputMode="numeric" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field label="Due date" htmlFor="pay-due">
              <TextInput id="pay-due" type="date" value={edit.due} onChange={(e) => setEdit({ ...edit, due: e.target.value })} />
            </Field>
            <Field label="Note to the sponsor" htmlFor="pay-note">
              <Textarea id="pay-note" rows={2} maxLength={500} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
            </Field>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={cancel !== null}
        onClose={() => setCancel(null)}
        title={`Cancel ${cancel?.row.reference ?? ""}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancel(null)}>
              Keep it
            </Button>
            <Button type="button" onClick={() => void saveCancel()} loading={saving} disabled={saving}>
              Cancel request
            </Button>
          </div>
        }
      >
        {cancel ? (
          <Field label="Reason (shown to the sponsor)" htmlFor="pay-cancel">
            <Textarea id="pay-cancel" rows={3} maxLength={300} value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
          </Field>
        ) : null}
      </Modal>
    </div>
  );
}
