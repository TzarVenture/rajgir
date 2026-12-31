"use client";

import { useState } from "react";
import { LuPlus } from "react-icons/lu";
import { adminCancelInfluencerPaymentAction, adminRecordInfluencerPaymentAction, adminUpdateInfluencerPaymentAction } from "@/app/actions/adminOps";
import { AdminTable, FormActions, Panel, formatDateTime, formatINR, td, useAdminAction } from "@/components/admin/shared";
import { DetailList } from "@/components/dashboard/DashboardParts";
import { Badge, Button, Field, Modal, Notice, Select, TextInput } from "@/components/ui";
import type { ApiAdminInfluencerDetail } from "@/lib/api";
import { formatDate } from "@/lib/event";
import { parseCount } from "@/lib/influencers";
import { ReasonModal } from "./ReasonModal";

type Payment = ApiAdminInfluencerDetail["payout"]["payments"][number];

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Where to pay this influencer, and what staff already paid. The money itself is sent outside the site. */
export function Payments({ influencer }: { influencer: ApiAdminInfluencerDetail }) {
  const { run } = useAdminAction();
  /** "new", or the payment being corrected. */
  const [editing, setEditing] = useState<"new" | Payment | null>(null);
  const [cancelling, setCancelling] = useState<{ id: string; amount: number } | null>(null);
  const { id, fullName, payout } = influencer;
  const d = payout.details;

  return (
    <Panel
      title="Payments"
      action={
        <Button size="sm" icon={LuPlus} onClick={() => setEditing("new")}>
          Record payment
        </Button>
      }
    >
      <div className="space-y-5 p-5">
        {d ? (
          <>
            <DetailList
              rows={[
                { label: "Account holder", value: d.accountHolder },
                { label: "UPI ID", value: d.upiId ?? "Not given" },
                { label: "Account number", value: d.accountNumber ?? "Not given" },
                { label: "IFSC", value: d.ifsc ?? "Not given" },
                { label: "Bank", value: d.bankName ?? "Not given" },
                { label: "PAN", value: d.pan },
              ]}
            />
            <p className="text-xs text-charcoal-500">Last changed {formatDateTime(d.updatedAt)}. If this is recent, confirm it with the influencer before you pay.</p>
          </>
        ) : (
          <Notice tone="info" title="No payment details yet">
            Ask the influencer to add them under Payout & payments in their dashboard.
          </Notice>
        )}

        <p className="text-sm font-semibold text-charcoal-900">Total paid: {formatINR(payout.total)}</p>
        <AdminTable columns={["Paid on", "Amount", "Reference", "Recorded by", ""]} isEmpty={!payout.payments.length} empty="No payments recorded yet." caption="Payments">
          {payout.payments.map((p) => (
            <tr key={p.id}>
              <td className={`${td} whitespace-nowrap`}>{formatDate(p.paidOn)}</td>
              <td className={`${td} tabular-nums ${p.cancelledAt ? "text-charcoal-500 line-through" : "font-semibold text-charcoal-900"}`}>{formatINR(p.amount)}</td>
              <td className={td}>
                {p.method === "UPI" ? "UPI" : "Bank"} <span className="break-all font-mono text-xs">{p.reference}</span>
                {p.note ? <p className="text-xs text-charcoal-600">{p.note}</p> : null}
              </td>
              <td className={`${td} text-xs text-charcoal-600`}>
                {p.recordedBy}
                <br />
                {formatDateTime(p.createdAt)}
              </td>
              <td className={td}>
                {p.cancelledAt ? (
                  <>
                    <Badge tone="neutral">Cancelled</Badge>
                    <p className="mt-1 text-xs text-charcoal-600">{p.cancelReason}</p>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setCancelling(p)}>
                      Cancel payment
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </AdminTable>
      </div>

      {editing ? <PaymentForm influencer={influencer} payment={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      {cancelling ? (
        <ReasonModal
          title={`Cancel the record of ${formatINR(cancelling.amount)}`}
          submitLabel="Cancel record"
          onClose={() => setCancelling(null)}
          onSubmit={(reason) => {
            setCancelling(null);
            run(() => adminCancelInfluencerPaymentAction(id, cancelling.id, reason.slice(0, 300)), `Payment record of ${fullName} cancelled.`);
          }}
        />
      ) : null}
    </Panel>
  );
}

/** Records a new payment, or corrects a typing mistake in one. */
function PaymentForm({ influencer, payment, onClose }: { influencer: ApiAdminInfluencerDetail; payment: Payment | null; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const details = influencer.payout.details;
  const [form, setForm] = useState(
    payment
      ? { amount: String(payment.amount), paidOn: payment.paidOn, method: payment.method as string, reference: payment.reference, note: payment.note ?? "" }
      : { amount: "", paidOn: today(), method: details && !details.upiId ? "BANK" : "UPI", reference: "", note: "" },
  );
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Modal open onClose={onClose} title={payment ? "Edit payment record" : `Record a payment to ${influencer.fullName}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const amount = parseCount(form.amount);
          if (!amount) return setError("Enter the amount in whole rupees.");
          setError("");
          run(
            async () => {
              const input = { amount, paidOn: form.paidOn, method: form.method === "BANK" ? ("BANK" as const) : ("UPI" as const), reference: form.reference.trim(), note: form.note.trim() };
              const res = payment ? await adminUpdateInfluencerPaymentAction(influencer.id, payment.id, input) : await adminRecordInfluencerPaymentAction(influencer.id, input);
              if (!res.success) setError(res.error ?? "Could not save the payment.");
              return res;
            },
            payment ? "Payment record saved." : "Payment recorded.",
            onClose,
          );
        }}
      >
        <p className="text-sm text-charcoal-600">
          {payment ? "Correct what was typed wrong. The change is logged and the influencer is told." : "Send the money first. This only records it and tells the influencer."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (₹)" htmlFor="pay-amount" required>
            <TextInput id="pay-amount" inputMode="numeric" required value={form.amount} onChange={set("amount")} />
          </Field>
          <Field label="Paid on" htmlFor="pay-date" required>
            <TextInput id="pay-date" type="date" required min="2020-01-01" max={today()} value={form.paidOn} onChange={set("paidOn")} />
          </Field>
          <Field label="Paid by" htmlFor="pay-method" required>
            <Select id="pay-method" value={form.method} onChange={set("method")}>
              <option value="UPI">UPI</option>
              <option value="BANK">Bank transfer</option>
            </Select>
          </Field>
          <Field label="Transaction reference" htmlFor="pay-reference" required hint="UTR or UPI transaction ID.">
            <TextInput id="pay-reference" required maxLength={64} value={form.reference} onChange={set("reference")} />
          </Field>
        </div>
        <Field label="Note" htmlFor="pay-note" hint="Optional. The influencer will see this.">
          <TextInput id="pay-note" maxLength={300} value={form.note} onChange={set("note")} />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <FormActions onCancel={onClose} submitLabel={payment ? "Save changes" : "Record payment"} pending={pending} />
      </form>
    </Modal>
  );
}
