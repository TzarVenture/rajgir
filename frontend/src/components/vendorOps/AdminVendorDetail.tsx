"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuArrowLeft, LuCheck, LuExternalLink, LuMessageSquareWarning, LuX } from "react-icons/lu";
import { reviewVendorProductsAction } from "@/app/actions/vendorOps";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiAdminVendorDetail } from "@/lib/api";
import {
  PRODUCT_LIST_STATUS_LABEL,
  PRODUCT_LIST_STATUS_TONE,
  PRODUCT_STATUS_LABEL,
  STALL_HOLD_LABEL,
  STALL_ORDER_STATUS_LABEL,
  VENDOR_STATUS_LABEL,
  isFoodVendor,
  priceRangeLabel,
  productKindLabel,
  vendorCategoryLabel,
} from "@/lib/vendors";
import { VendorThread } from "./VendorThread";

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—");
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

type Decision = "APPROVE" | "CHANGES" | "REJECT";
type ItemDecision = { status: "APPROVED" | "REJECTED"; note: string };

/**
 * One vendor for the organisers: their product list with a decision per item, the stall they hold or own, their
 * payments, and the conversation. The review is refused by the API if the vendor changed the list after this page
 * was opened, so nobody approves a list they have not seen.
 */
export function AdminVendorDetail({ data }: { data: ApiAdminVendorDetail }) {
  const router = useRouter();
  const { vendor, heldStall, orders } = data;
  const [items, setItems] = useState<Record<string, ItemDecision>>(() =>
    Object.fromEntries(
      vendor.products.map((p) => [p.id, { status: p.status === "REJECTED" ? "REJECTED" : "APPROVED", note: p.reviewNote ?? "" } as ItemDecision]),
    ),
  );
  const [dialog, setDialog] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const food = isFoodVendor(vendor.stallCategory, vendor.stallSize);
  const reviewable = vendor.products.length > 0 && vendor.productsStatus !== "DRAFT";
  const approvedCount = vendor.products.filter((p) => items[p.id]?.status === "APPROVED").length;
  const name = `${vendor.user.firstName} ${vendor.user.lastName}`.trim();

  const setItem = (id: string, patch: Partial<ItemDecision>) => setItems((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const decide = async () => {
    if (!dialog || busy) return;
    setBusy(true);
    setFlash(null);
    const list = vendor.products.map((p) => ({ id: p.id, status: items[p.id].status, note: items[p.id].note.trim() || undefined }));
    const res = await reviewVendorProductsAction(vendor.id, dialog, note.trim() || undefined, dialog === "REJECT" ? undefined : list, vendor.productsVersion);
    setBusy(false);
    if (!res.success) {
      setFlash({ tone: "error", text: res.error ?? "Could not save the review." });
      setDialog(null);
      return;
    }
    setFlash({
      tone: "success",
      text: dialog === "APPROVE" ? "Product list approved. The vendor can now pay for a stall." : dialog === "CHANGES" ? "Changes requested. The vendor has been told." : "Product list rejected. The vendor has been told.",
    });
    setDialog(null);
    setNote("");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/vendors" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
            <LuArrowLeft className="h-4 w-4" aria-hidden /> All vendors
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-charcoal-900">{vendor.businessName}</h1>
          <p className="text-sm text-charcoal-600">
            {name} · {vendor.user.email}
            {vendor.user.phone ? ` · ${vendor.user.phone}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={vendor.status === "rejected" ? "error" : vendor.status === "pending" ? "warning" : "success"}>{VENDOR_STATUS_LABEL[vendor.status] ?? vendor.status}</Badge>
          <Badge tone={PRODUCT_LIST_STATUS_TONE[vendor.productsStatus] ?? "neutral"}>Products: {PRODUCT_LIST_STATUS_LABEL[vendor.productsStatus] ?? vendor.productsStatus}</Badge>
          {vendor.accountStatus === "SUSPENDED" ? <Badge tone="error">Account suspended</Badge> : null}
        </div>
      </div>

      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Saved" : "Not saved"}>
          {flash.text}
        </Notice>
      ) : null}
      {data.unreadBeforeOpen > 0 ? (
        <Notice tone="info" title={`${data.unreadBeforeOpen} new message${data.unreadBeforeOpen > 1 ? "s" : ""} from this vendor`}>
          See Messages below.
        </Notice>
      ) : null}

      <SectionCard
        title="Products"
        description={
          vendor.productsStatus === "SUBMITTED"
            ? `Sent for review ${when(vendor.productsSubmittedAt)}. Choose for each item, then approve, ask for changes or reject.`
            : vendor.productsReviewedAt
              ? `Last reviewed ${when(vendor.productsReviewedAt)} by ${vendor.productsReviewedBy ?? "staff"}.${vendor.productsReviewNote ? ` Note: ${vendor.productsReviewNote}` : ""}`
              : "The vendor has not sent their list yet."
        }
      >
        {vendor.products.length === 0 ? (
          <p className="text-sm text-charcoal-500">No products listed yet.</p>
        ) : (
          <ul className="space-y-3">
            {vendor.products.map((p) => {
              const d = items[p.id];
              return (
                <li key={p.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-charcoal-900">
                        {p.name}
                        {priceRangeLabel(p.priceMin, p.priceMax) ? <span className="font-normal text-charcoal-600"> · {priceRangeLabel(p.priceMin, p.priceMax)}</span> : null}
                      </p>
                      <p className="text-xs text-charcoal-500">
                        {productKindLabel(p.kind)} · updated {when(p.updatedAt)}
                        {p.isLocked && p.lockedStallNumbers?.length ? ` · Locked on booked stall ${p.lockedStallNumbers.join(", ")}` : ""}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-charcoal-700">{p.description}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-charcoal-500">
          Products do not need separate approval here. Review them together with each stall application under{" "}
          <Link href="/admin/vendors" className="font-semibold text-brand-red hover:underline">
            Vendors → Stall Interests
          </Link>
          .
        </p>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Stall">
          {vendor.expoStall ? (
            <div className="space-y-1 text-sm text-charcoal-700">
              <p className="font-semibold text-charcoal-900">
                Stall {vendor.expoStall.stallNumber} · {vendor.expoStall.expoZone}
              </p>
              <p>
                {vendor.expoStall.stallSize} · {inr(vendor.expoStall.fee)}
                {vendor.expoStall.moveInSlot ? ` · move-in ${vendor.expoStall.moveInSlot}` : ""}
              </p>
            </div>
          ) : heldStall ? (
            <div className="space-y-1 text-sm text-charcoal-700">
              <p className="font-semibold text-charcoal-900">
                Holding stall {heldStall.stallNumber} · {heldStall.expoZone}
              </p>
              <p>
                {STALL_HOLD_LABEL[heldStall.holdKind ?? "CHECKOUT"] ?? "Held"} until {when(heldStall.heldUntil)} · {inr(heldStall.fee)}
                {vendor.electricPowerRequired && heldStall.powerFee ? ` + ${inr(heldStall.powerFee)} power` : ""}
              </p>
            </div>
          ) : (
            <p className="text-sm text-charcoal-500">No stall yet. Allocate one by hand from the Vendors list, or the vendor books one after approval.</p>
          )}
          <p className="mt-3 text-xs text-charcoal-500">
            Change rates, power charges and move-in times on{" "}
            <Link href="/admin/expo-stalls" className="font-semibold text-brand-red hover:underline">
              Expo Stalls
            </Link>
            .
          </p>
        </SectionCard>

        <SectionCard title="Application">
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-charcoal-500">Category</dt>
            <dd className="text-charcoal-900">{vendorCategoryLabel(vendor.stallCategory, vendor.categoryOther)}</dd>
            <dt className="text-charcoal-500">Size wanted</dt>
            <dd className="text-charcoal-900">{vendor.stallSize}</dd>
            <dt className="text-charcoal-500">Electricity</dt>
            <dd className="text-charcoal-900">{vendor.electricPowerRequired ? "Needed" : "Not needed"}</dd>
            <dt className="text-charcoal-500">FSSAI</dt>
            <dd className="text-charcoal-900">
              {vendor.fssaiNumber ?? (food ? "Missing" : "Not needed")}
              {vendor.complianceVerifiedAt ? " · verified" : ""}
              {vendor.hasFssaiDocument ? (
                <a href={`/api/admin/vendors/${vendor.id}/fssai-document`} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 font-semibold text-brand-red hover:underline">
                  Certificate <LuExternalLink className="h-3 w-3" aria-hidden />
                </a>
              ) : null}
            </dd>
            <dt className="text-charcoal-500">Applied</dt>
            <dd className="text-charcoal-900">{when(vendor.submittedAt)}</dd>
          </dl>
        </SectionCard>
      </div>

      <SectionCard title="Payments" description="Refunds are recorded on Stall Payments & Refunds.">
        {orders.length === 0 ? (
          <p className="text-sm text-charcoal-500">No payments yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-charcoal-200 bg-white px-3 py-2">
                <span>
                  Stall {o.stallNumber ?? "—"} · {inr(o.amount)}
                  {o.powerFee ? ` (incl. ${inr(o.powerFee)} power)` : ""} · {when(o.paidAt ?? o.createdAt)}
                </span>
                <Badge tone={o.status === "PAID" ? "success" : o.status === "REFUND_DUE" ? "warning" : "neutral"}>{STALL_ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Messages" description="The vendor sees everything here except staff-only notes. Reviews and stall changes are recorded as lines in this thread.">
        <VendorThread messages={vendor.messages} viewer="staff" vendorId={vendor.id} />
      </SectionCard>

      <Modal
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog === "APPROVE" ? "Approve the product list" : dialog === "CHANGES" ? "Ask for changes" : "Reject the product list"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={decide} loading={busy} disabled={busy || (dialog !== "APPROVE" && !note.trim())}>
              {dialog === "APPROVE" ? "Approve and notify" : "Send to vendor"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-charcoal-700">
          {dialog === "APPROVE" ? (
            <p>
              {approvedCount} item(s) allowed, {vendor.products.length - approvedCount} not allowed. The vendor can then pay for a stall
              {heldStall && !vendor.expoStall ? `; stall ${heldStall.stallNumber} stays reserved for them for 2 more days` : ""}.
            </p>
          ) : dialog === "REJECT" ? (
            <p>Every item is marked not allowed{heldStall ? ` and stall ${heldStall.stallNumber} is released` : ""}. The vendor can change the list and send it again.</p>
          ) : (
            <p>The vendor edits the list and sends it again. Item decisions you made above are saved with it.</p>
          )}
          <Field label={dialog === "APPROVE" ? "Note to the vendor (optional)" : "What should the vendor change?"} htmlFor="review-note" required={dialog !== "APPROVE"}>
            <Textarea id="review-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
