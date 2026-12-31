"use client";

import { useState, type ReactNode } from "react";
import { LuLandmark, LuPencil, LuPlus, LuSmartphone, LuTrash2, LuUserRound } from "react-icons/lu";
import type { IconType } from "react-icons";
import { deleteMyPayoutDetails, saveMyPayoutDetails } from "@/app/actions/influencer";
import { useRun } from "@/components/influencer/useRun";
import { Button, ChoiceCard, Field, Modal, Notice, TextInput } from "@/components/ui";
import type { ApiPayoutDetails, ApiPayoutDetailsInput } from "@/lib/api";
import { formatDateTime } from "@/lib/event";
import { compact, payoutErrors, upiProblem, type PayoutDraft, type PayoutErrors, type PayoutPart } from "@/lib/payout";

const TITLES: Record<PayoutPart, string> = { payee: "Account holder and PAN", upi: "UPI ID", bank: "Bank account" };
const CLEAR: Record<"upi" | "bank", ApiPayoutDetailsInput> = { upi: { upiId: "" }, bank: { accountNumber: "", ifsc: "", bankName: "" } };

/** Where the influencer is paid: set up once, then shown read-only with edit, add and delete for each part. */
export function PayoutDetails({ saved, locked }: { saved: ApiPayoutDetails | null; locked: boolean }) {
  const [editing, setEditing] = useState<PayoutPart | null>(null);
  const [removing, setRemoving] = useState<"upi" | "bank" | "all" | null>(null);
  const [message, setMessage] = useState("");
  const { pending, error, setError, run } = useRun();

  const status = (
    <div aria-live="polite" className="empty:hidden">
      {message ? <Notice tone="success">{message}</Notice> : null}
    </div>
  );

  if (!saved) {
    return (
      <div className="space-y-5">
        {status}
        {locked ? <p className="text-sm text-charcoal-600">Your influencer profile is not active, so payment details cannot be added.</p> : <Setup onSaved={() => setMessage("Payment details saved.")} />}
      </div>
    );
  }

  const hasBank = Boolean(saved.accountNumber);
  const hasUpi = Boolean(saved.upiId);
  const open = (part: PayoutPart) => {
    setMessage("");
    setEditing(part);
  };
  const ask = (what: "upi" | "bank" | "all") => {
    setMessage("");
    setError("");
    setRemoving(what);
  };
  // One way to be paid must stay; removing the last one means deleting everything.
  const removable = hasBank && hasUpi && !locked;

  return (
    <div className="space-y-4">
      {status}
      <Part icon={LuUserRound} title={TITLES.payee} onEdit={locked ? undefined : () => open("payee")}>
        <Row label="Name" value={saved.accountHolder} />
        <Row label="PAN" value={saved.pan} mono />
      </Part>

      <Part icon={LuSmartphone} title={TITLES.upi} onEdit={hasUpi && !locked ? () => open("upi") : undefined} onRemove={hasUpi && removable ? () => ask("upi") : undefined} onAdd={!hasUpi && !locked ? () => open("upi") : undefined}>
        {saved.upiId ? <Row label="UPI ID" value={saved.upiId} mono /> : <p className="text-sm text-charcoal-500">Not added.</p>}
        {saved.upiId && upiProblem(saved.upiId) ? <Notice tone="warning">{upiProblem(saved.upiId)} Please correct it so you can be paid.</Notice> : null}
      </Part>

      <Part icon={LuLandmark} title={TITLES.bank} onEdit={hasBank && !locked ? () => open("bank") : undefined} onRemove={hasBank && removable ? () => ask("bank") : undefined} onAdd={!hasBank && !locked ? () => open("bank") : undefined}>
        {hasBank ? (
          <>
            <Row label="Bank" value={saved.bankName} />
            <Row label="Account number" value={saved.accountNumber} mono />
            <Row label="IFSC" value={saved.ifsc} mono />
          </>
        ) : (
          <p className="text-sm text-charcoal-500">Not added.</p>
        )}
      </Part>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-xs text-charcoal-500">Last updated {formatDateTime(saved.updatedAt)}. The organisers are told when you change these.</p>
        <Button size="sm" variant="secondary" icon={LuTrash2} onClick={() => ask("all")}>
          Delete all details
        </Button>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing ? `${(editing === "upi" && !hasUpi) || (editing === "bank" && !hasBank) ? "Add" : "Edit"}: ${TITLES[editing]}` : ""}>
        {editing ? (
          <PayoutForm
            parts={[editing]}
            saved={saved}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setMessage(`${TITLES[editing]} saved.`);
              setEditing(null);
            }}
          />
        ) : null}
      </Modal>

      <Modal open={removing !== null} onClose={() => setRemoving(null)} title={removing === "all" ? "Delete all payment details" : removing ? `Remove: ${TITLES[removing]}` : ""}>
        {removing ? (
          <div className="space-y-4">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <p className="text-sm text-charcoal-700">
              {removing === "all"
                ? "Your name, PAN, UPI ID and bank account are deleted. The organisers cannot pay you until you add details again. Your payment history stays."
                : `The organisers will pay you by ${removing === "upi" ? "bank transfer" : "UPI"} only.`}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" disabled={pending} onClick={() => setRemoving(null)}>
                Keep
              </Button>
              <Button
                size="md"
                loading={pending}
                onClick={() =>
                  run(
                    () => (removing === "all" ? deleteMyPayoutDetails() : saveMyPayoutDetails(CLEAR[removing])),
                    () => {
                      setMessage(removing === "all" ? "Payment details deleted." : `${TITLES[removing]} removed.`);
                      setRemoving(null);
                    },
                  )
                }
              >
                {removing === "all" ? "Delete all" : "Remove"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function Part({ icon: Icon, title, onEdit, onRemove, onAdd, children }: { icon: IconType; title: string; onEdit?: () => void; onRemove?: () => void; onAdd?: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-card border border-charcoal-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-charcoal-900">
          <Icon className="h-4 w-4 text-charcoal-500" aria-hidden /> {title}
        </h3>
        <div className="flex gap-2">
          {onEdit ? (
            <Button size="sm" variant="secondary" icon={LuPencil} onClick={onEdit} aria-label={`Edit ${title}`}>
              Edit
            </Button>
          ) : null}
          {onRemove ? (
            <Button size="sm" variant="secondary" icon={LuTrash2} onClick={onRemove} aria-label={`Remove ${title}`}>
              Remove
            </Button>
          ) : null}
          {onAdd ? (
            <Button size="sm" variant="secondary" icon={LuPlus} onClick={onAdd} aria-label={`Add ${title}`}>
              Add
            </Button>
          ) : null}
        </div>
      </div>
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <dl className="flex flex-wrap justify-between gap-x-4 text-sm">
      <dt className="text-charcoal-500">{label}</dt>
      <dd className={`break-all font-semibold text-charcoal-900 ${mono ? "font-mono" : ""}`}>{value}</dd>
    </dl>
  );
}

/** First time: pick one way to be paid. The other can be added later. */
function Setup({ onSaved }: { onSaved: () => void }) {
  const [method, setMethod] = useState<"upi" | "bank">("upi");
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-charcoal-800">How do you want to be paid?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["upi", LuSmartphone, "UPI", "Paid to your UPI ID"], ["bank", LuLandmark, "Bank account", "Paid by bank transfer"]] as const).map(([value, Icon, title, text]) => (
            <ChoiceCard key={value} selected={method === value} onClick={() => setMethod(value)}>
              <span className="flex items-center gap-2 text-sm font-bold text-charcoal-900">
                <Icon className="h-4 w-4" aria-hidden /> {title}
              </span>
              <span className="mt-0.5 block text-xs text-charcoal-600">{text}</span>
            </ChoiceCard>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-charcoal-500">You can add the other one later.</p>
      </fieldset>
      <PayoutForm parts={[method, "payee"]} saved={null} onSaved={onSaved} />
    </div>
  );
}

function PayoutForm({ parts, saved, onSaved, onCancel }: { parts: PayoutPart[]; saved: ApiPayoutDetails | null; onSaved: () => void; onCancel?: () => void }) {
  const { pending, error, run } = useRun();
  const [errors, setErrors] = useState<PayoutErrors>({});
  // Saved numbers come back masked, so those fields start empty and empty means "keep it".
  const [draft, setDraft] = useState<PayoutDraft>({
    accountHolder: saved?.accountHolder ?? "",
    pan: "",
    upiId: saved?.upiId ?? "",
    accountNumber: "",
    confirmAccount: "",
    ifsc: saved?.ifsc ?? "",
    bankName: saved?.bankName ?? "",
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = payoutErrors(draft, parts, { pan: Boolean(saved), accountNumber: Boolean(saved?.accountNumber) });
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) return document.getElementById(`payout-${first}`)?.focus();
    const input: ApiPayoutDetailsInput = {};
    if (parts.includes("payee")) {
      input.accountHolder = draft.accountHolder.trim();
      if (draft.pan.trim()) input.pan = compact(draft.pan);
    }
    if (parts.includes("upi")) input.upiId = draft.upiId.trim();
    if (parts.includes("bank")) {
      if (draft.accountNumber.trim()) input.accountNumber = compact(draft.accountNumber);
      input.ifsc = compact(draft.ifsc);
      input.bankName = draft.bankName.trim();
    }
    run(() => saveMyPayoutDetails(input), onSaved);
  }

  const field = (key: keyof PayoutDraft, label: string, options: { hint?: string; required?: boolean; upper?: boolean } & React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const { hint, required = true, upper, ...input } = options;
    const id = `payout-${key}`;
    return (
      <Field label={label} htmlFor={id} required={required} hint={hint} error={errors[key]}>
        <TextInput
          id={id}
          value={draft[key]}
          onChange={(e) => {
            const value = upper ? e.target.value.toUpperCase() : e.target.value;
            setDraft((d) => ({ ...d, [key]: value }));
            setErrors((current) => ({ ...current, [key]: undefined }));
          }}
          aria-required={required}
          aria-invalid={Boolean(errors[key])}
          aria-describedby={errors[key] || hint ? `${id}-message` : undefined}
          autoComplete="off"
          spellCheck={false}
          {...input}
        />
      </Field>
    );
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {error ? <Notice tone="error">{error}</Notice> : null}
      {parts.includes("upi") ? field("upiId", "UPI ID", { hint: "You find it in your UPI app, for example name@okbank.", placeholder: "name@okbank", maxLength: 130, inputMode: "email", autoCapitalize: "none" }) : null}
      {parts.includes("bank") ? (
        <>
          {field("bankName", "Bank name", { placeholder: "State Bank of India", maxLength: 120 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("accountNumber", saved?.accountNumber ? "New account number" : "Account number", {
              required: !saved?.accountNumber,
              hint: saved?.accountNumber ? `Saved: ${saved.accountNumber}. Leave empty to keep it.` : undefined,
              inputMode: "numeric",
              maxLength: 24,
            })}
            {!saved?.accountNumber || draft.accountNumber
              ? field("confirmAccount", "Confirm account number", { hint: "Type it again.", inputMode: "numeric", maxLength: 24, onPaste: (e) => e.preventDefault() })
              : null}
          </div>
          {field("ifsc", "IFSC", { hint: "11 characters, on your passbook or cheque.", placeholder: "SBIN0001234", maxLength: 14, upper: true })}
        </>
      ) : null}
      {parts.includes("payee") ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {field("accountHolder", "Account holder name", { hint: "As the bank has it.", maxLength: 120 })}
          {field("pan", saved ? "New PAN" : "PAN", { required: !saved, hint: saved ? `Saved: ${saved.pan}. Leave empty to keep it.` : "For the organisers' tax records.", placeholder: saved ? undefined : "ABCDE1234F", maxLength: 12, upper: true })}
        </div>
      ) : null}
      <div className={onCancel ? "flex justify-end gap-2" : undefined}>
        {onCancel ? (
          <Button variant="secondary" size="md" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="md" loading={pending}>
          {onCancel ? "Save changes" : "Save payment details"}
        </Button>
      </div>
    </form>
  );
}
