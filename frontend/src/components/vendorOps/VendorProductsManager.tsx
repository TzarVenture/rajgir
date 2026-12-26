"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuPencil, LuPlus, LuSend, LuTrash2 } from "react-icons/lu";
import { createVendorProductAction, deleteVendorProductAction, submitVendorProductsAction, updateVendorProductAction } from "@/app/actions/vendorOps";
import type { ApiExpoStall, ApiVendorProduct, ApiVendorProducts } from "@/lib/api";
import {
  PRODUCT_LIST_STATUS_LABEL,
  PRODUCT_LIST_STATUS_TONE,
  PRODUCT_STATUS_LABEL,
  STALL_HOLD_LABEL,
  VENDOR_PRODUCT_KIND_OPTIONS,
  priceRangeLabel,
  productKindLabel,
} from "@/lib/vendors";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea, buttonClasses } from "@/components/ui";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "");
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

type Draft = { name: string; description: string; kind: string; priceMin: string; priceMax: string };
const EMPTY: Draft = { name: "", description: "", kind: "", priceMin: "", priceMax: "" };
const toDraft = (p: ApiVendorProduct): Draft => ({
  name: p.name,
  description: p.description,
  kind: p.kind,
  priceMin: p.priceMin == null ? "" : String(p.priceMin),
  priceMax: p.priceMax == null ? "" : String(p.priceMax),
});

/**
 * The vendor's product list: what they will sell, each item's review result, and sending the list to the organisers
 * (optionally reserving a stall meanwhile). The API enforces every rule; this shows the state and explains it.
 */
export function VendorProductsManager({ data, stalls, electricPowerRequired }: { data: ApiVendorProducts; stalls: ApiExpoStall[]; electricPowerRequired: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ApiVendorProduct | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stallId, setStallId] = useState("");

  const { status, products } = data;
  const decided = status === "APPROVED" || status === "CHANGES_REQUESTED" || status === "REJECTED";
  const canReserve = data.vendorStatus !== "pending" && !data.allocatedStall;
  const choices = stalls.filter((s) => s.eligible !== false && (!electricPowerRequired || s.powerAvailable !== false));

  const open = (p: ApiVendorProduct | "new") => {
    setEditing(p);
    setDraft(p === "new" ? EMPTY : toDraft(p));
    setError(null);
  };

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>, done: string, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await fn();
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Something went wrong. Please try again.");
    setNotice(done);
    after?.();
    router.refresh();
  };

  const save = () => {
    const payload = {
      name: draft.name,
      description: draft.description,
      kind: draft.kind,
      priceMin: draft.priceMin === "" ? null : Number(draft.priceMin),
      priceMax: draft.priceMax === "" ? null : Number(draft.priceMax),
    };
    const target = editing;
    return run(
      () => (target && target !== "new" ? updateVendorProductAction(target.id, payload) : createVendorProductAction(payload)),
      target && target !== "new" ? "Product saved." : "Product added.",
      () => setEditing(null),
    );
  };

  const remove = (p: ApiVendorProduct) => {
    if (!window.confirm(`Remove "${p.name}" from your list?`)) return;
    return run(() => deleteVendorProductAction(p.id), "Product removed.");
  };

  const submit = () => run(() => submitVendorProductsAction(stallId || undefined), stallId ? "Sent for review. The stall is reserved for you meanwhile." : "Sent for review.", () => setStallId(""));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={PRODUCT_LIST_STATUS_TONE[status] ?? "neutral"}>{PRODUCT_LIST_STATUS_LABEL[status] ?? status}</Badge>
        {data.submittedAt && status === "SUBMITTED" ? <span className="text-xs text-charcoal-500">Sent {when(data.submittedAt)}</span> : null}
        {data.reviewedAt && decided ? <span className="text-xs text-charcoal-500">Reviewed {when(data.reviewedAt)}</span> : null}
      </div>

      {notice ? (
        <Notice tone="success" title="Done">
          {notice}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" title="Not saved">
          {error}
        </Notice>
      ) : null}

      {status === "APPROVED" ? (
        <Notice tone="success" title="Your product list is approved">
          {data.allocatedStall
            ? `Your stall ${data.allocatedStall.stallNumber} is booked. If you change the list, it goes back to the organisers for review.`
            : "You can now pay for a stall. If you change the list, it goes back to the organisers for review before you can pay."}
          {data.reviewNote ? <span className="mt-1 block">Note from the organisers: {data.reviewNote}</span> : null}
          {!data.allocatedStall ? (
            <Link href="/dashboard/vendor/stalls" className={`${buttonClasses({ variant: "primary", size: "sm" })} mt-3`}>
              Book and pay for a stall
            </Link>
          ) : null}
        </Notice>
      ) : status === "CHANGES_REQUESTED" ? (
        <Notice tone="warning" title="The organisers asked for changes">
          {data.reviewNote}
          <span className="mt-1 block">Edit the list below, then send it again.</span>
        </Notice>
      ) : status === "REJECTED" ? (
        <Notice tone="error" title="Your product list was not approved">
          {data.reviewNote} You can change the list and send it again, or write to the expo desk under Messages.
        </Notice>
      ) : status === "SUBMITTED" ? (
        <Notice tone="info" title="Waiting for the organisers">
          You will be notified when they have reviewed your list. You can still edit it; they always review the latest version.
        </Notice>
      ) : (
        <Notice tone="info" title="Tell the organisers what you will sell">
          List every product or service you plan to sell, then send the list for review. You can pay for a stall once it is approved.
        </Notice>
      )}

      {data.needsFssai ? (
        <Notice tone="warning" title="FSSAI number needed">
          Food and drink need a 14-digit FSSAI number before you can pay for a stall.{" "}
          <Link href="/dashboard/vendor/compliance" className="font-semibold underline">
            Open compliance
          </Link>
        </Notice>
      ) : null}

      {data.heldStall ? (
        <Notice tone="info" title={`Stall ${data.heldStall.stallNumber} is held for you`}>
          {STALL_HOLD_LABEL[data.heldStall.holdKind ?? "CHECKOUT"] ?? "Held"} until {when(data.heldStall.heldUntil)} ({data.heldStall.expoZone}, {inr(data.heldStall.fee)}
          {electricPowerRequired && data.heldStall.powerFee ? ` + ${inr(data.heldStall.powerFee)} for power` : ""}).
        </Notice>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-charcoal-900">
          Products ({products.length} of {data.maxProducts})
        </h3>
        <Button type="button" size="sm" icon={LuPlus} onClick={() => open("new")} disabled={busy || products.length >= data.maxProducts || data.vendorStatus === "rejected"}>
          Add product
        </Button>
      </div>

      {products.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-300 p-6 text-center text-sm text-charcoal-500">No products yet. Add the first one.</p>
      ) : (
        <ul className="space-y-3">
          {products.map((p) => (
            <li key={p.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-charcoal-900">
                    {p.name} {priceRangeLabel(p.priceMin, p.priceMax) ? <span className="font-normal text-charcoal-600">· {priceRangeLabel(p.priceMin, p.priceMax)}</span> : null}
                  </p>
                  <p className="text-xs text-charcoal-500">{productKindLabel(p.kind)}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-charcoal-700">{p.description}</p>
                  {p.reviewNote ? <p className="mt-1 text-xs font-medium text-amber-800">Organisers: {p.reviewNote}</p> : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={p.status === "APPROVED" ? "success" : p.status === "REJECTED" ? "error" : "neutral"}>{PRODUCT_STATUS_LABEL[p.status] ?? p.status}</Badge>
                  <Button type="button" size="sm" variant="secondary" icon={LuPencil} onClick={() => open(p)} disabled={busy} aria-label={`Edit ${p.name}`}>
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="tertiary" icon={LuTrash2} onClick={() => remove(p)} disabled={busy} aria-label={`Remove ${p.name}`}>
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {status !== "APPROVED" && products.length > 0 && data.vendorStatus !== "rejected" ? (
        <div className="space-y-3 rounded-xl border border-charcoal-200 bg-surface-soft p-4">
          <h3 className="text-sm font-bold text-charcoal-900">{status === "SUBMITTED" ? "Reserve a stall while you wait" : "Send your list for review"}</h3>
          {canReserve ? (
            <Field
              label="Reserve a stall while the list is reviewed (optional)"
              htmlFor="reserve-stall"
              hint="Nobody else can book it while the organisers review your list (up to 3 days). After approval it is kept for you for 2 more days to pay."
            >
              <Select id="reserve-stall" value={stallId} onChange={(e) => setStallId(e.target.value)}>
                <option value="">{data.heldStall ? `Keep stall ${data.heldStall.stallNumber}` : "No stall for now"}</option>
                {choices
                  .filter((s) => s.id !== data.heldStall?.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Stall {s.stallNumber} · {s.expoZone} · {s.stallSize} · {inr(s.total ?? s.fee)}
                    </option>
                  ))}
              </Select>
            </Field>
          ) : data.vendorStatus === "pending" ? (
            <p className="text-xs text-charcoal-600">You can reserve a stall once your application is approved.</p>
          ) : null}
          <Button type="button" icon={LuSend} onClick={submit} loading={busy} disabled={busy || (status === "SUBMITTED" && !stallId)}>
            {status === "SUBMITTED" ? "Reserve this stall" : "Send for review"}
          </Button>
        </div>
      ) : null}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Add a product" : "Edit product"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={save} loading={busy} disabled={busy}>
              Save
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {error ? (
            <Notice tone="error" title="Not saved">
              {error}
            </Notice>
          ) : null}
          {status === "APPROVED" && editing !== "new" ? (
            <Notice tone="warning" title="This sends your list back for review">
              Your list is approved. Saving a change sends it back to the organisers{data.allocatedStall ? "" : ", and you cannot pay for a stall until they approve it again"}.
            </Notice>
          ) : null}
          <Field label="Product or service" htmlFor="p-name" required>
            <TextInput id="p-name" maxLength={120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Masala chai (150 ml)" />
          </Field>
          <Field label="Kind" htmlFor="p-kind" required>
            <Select id="p-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
              <option value="">Choose...</option>
              {VENDOR_PRODUCT_KIND_OPTIONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description" htmlFor="p-desc" required hint="What it is, sizes or variants, and anything the organisers should know.">
            <Textarea id="p-desc" rows={3} maxLength={600} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Lowest price (₹)" htmlFor="p-min">
              <TextInput id="p-min" inputMode="numeric" value={draft.priceMin} onChange={(e) => setDraft({ ...draft, priceMin: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field label="Highest price (₹)" htmlFor="p-max">
              <TextInput id="p-max" inputMode="numeric" value={draft.priceMax} onChange={(e) => setDraft({ ...draft, priceMax: e.target.value.replace(/\D/g, "") })} />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
