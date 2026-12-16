"use client";

import { useMemo, useState } from "react";
import { LuCheck, LuExternalLink, LuFlag, LuPlus, LuReceipt, LuStore, LuTrash2, LuUndo2, LuX } from "react-icons/lu";
import {
  adminAllocateVendorStallAction,
  adminDeleteExpoStallAction,
  adminRefundStallOrderAction,
  adminReleaseExpoStallsAction,
  adminReviewApplicationAction,
  adminUnassignStallAction,
  adminUpdateExpoStallStatusAction,
  adminVendorComplianceAction,
} from "@/app/actions/adminOps";
import type { ApiAdminApplications, ApiAdminStallOrder, ApiExpoStall } from "@/lib/api";
import {
  STALL_ORDER_STATUS_LABEL,
  VENDOR_CATEGORY_OPTIONS,
  VENDOR_STALL_SIZE_OPTIONS,
  defaultMoveInLabel,
  isFoodVendor,
  vendorCategoryLabel,
} from "@/lib/vendors";
import { Badge, Button, ChoiceChip, Field, Modal, Select, TextInput, Textarea } from "@/components/ui";
import { AdminTable, StatusBadge, Toolbar, formatDateTime, formatINR, matches, td, useAdminAction } from "@/components/admin/shared";

type VendorRow = ApiAdminApplications["vendors"][number];
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const NEW_STALL = "__new__";

/* ================================================================================================
 * /admin/vendors — applications, compliance and stall allocation
 * ============================================================================================== */

type VendorFilter = "all" | "pending" | "approved" | "stall_allocated" | "rejected" | "compliance";

export function VendorApplicationsSection({ vendors, stalls }: { vendors: VendorRow[]; stalls: ApiExpoStall[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [filter, setFilter] = useState<VendorFilter>("all");
  const [search, setSearch] = useState("");
  const [allocating, setAllocating] = useState<VendorRow | null>(null);
  const [flagging, setFlagging] = useState<VendorRow | null>(null);
  const [flagNote, setFlagNote] = useState("");

  const needsCompliance = (v: VendorRow) => isFoodVendor(str(v.stallCategory), str(v.stallSize)) && !v.complianceVerifiedAt && v.status !== "rejected";

  const counts = useMemo(
    () => ({
      all: vendors.length,
      pending: vendors.filter((v) => v.status === "pending").length,
      approved: vendors.filter((v) => v.status === "approved").length,
      stall_allocated: vendors.filter((v) => v.status === "stall_allocated").length,
      rejected: vendors.filter((v) => v.status === "rejected").length,
      compliance: vendors.filter(needsCompliance).length,
    }),
    [vendors],
  );

  const shown = vendors.filter(
    (v) =>
      (filter === "all" ? true : filter === "compliance" ? needsCompliance(v) : v.status === filter) &&
      matches(search, str(v.businessName), str(v.stallCategory), str(v.categoryOther), str(v.stallNumber), str(v.fssaiNumber), v.contact.fullName, v.contact.email),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter vendors">
        {(
          [
            ["all", `All (${counts.all})`],
            ["pending", `Pending (${counts.pending})`],
            ["compliance", `FSSAI to verify (${counts.compliance})`],
            ["approved", `Approved, no stall (${counts.approved})`],
            ["stall_allocated", `Stall allocated (${counts.stall_allocated})`],
            ["rejected", `Rejected (${counts.rejected})`],
          ] as Array<[VendorFilter, string]>
        ).map(([value, label]) => (
          <ChoiceChip key={value} selected={filter === value} onClick={() => setFilter(value)}>
            {label}
          </ChoiceChip>
        ))}
      </div>
      <Toolbar search={search} onSearch={setSearch} placeholder="Search business, stall, FSSAI, contact..." />

      <AdminTable caption="Vendor applications" columns={["Business & Contact", "Category & Needs", "Compliance", "Stall", "Status", "Actions"]} empty="No vendors match this filter." isEmpty={shown.length === 0}>
        {shown.map((v) => {
          const biz = str(v.businessName) || "Vendor";
          const st = str(v.status) || "pending";
          const food = isFoodVendor(str(v.stallCategory), str(v.stallSize));
          const refundDue = Number(v.refundDueOrders ?? 0);
          return (
            <tr key={v.id} className="hover:bg-slate-50/80">
              <td className={td}>
                <p className="font-semibold text-slate-900">{biz}</p>
                <p className="text-xs text-slate-500">
                  {v.contact.fullName} • {v.contact.email}
                  {v.contact.phone ? ` • ${v.contact.phone}` : ""}
                </p>
                <p className="text-xs text-slate-400">Applied {formatDateTime(str(v.submittedAt))}</p>
              </td>
              <td className={`${td} text-xs text-slate-700`}>
                <p className="font-medium text-slate-900">{vendorCategoryLabel(str(v.stallCategory), str(v.categoryOther) || null)}</p>
                <p className="text-slate-500">
                  {str(v.stallSize) || "—"} • {v.electricPowerRequired ? "Power needed" : "No power"}
                </p>
              </td>
              <td className={`${td} text-xs`}>
                {food || v.fssaiNumber || v.hasFssaiDocument ? (
                  <div className="space-y-1">
                    <p className={v.fssaiNumber ? "text-slate-800" : "font-semibold text-red-700"}>FSSAI: {str(v.fssaiNumber) || "missing"}</p>
                    {v.hasFssaiDocument ? (
                      <a href={`/api/admin/vendors/${v.id}/fssai-document`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-red hover:underline">
                        View certificate <LuExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    ) : (
                      <p className="text-slate-500">No certificate</p>
                    )}
                    {v.complianceVerifiedAt ? (
                      <Badge tone="success">Verified {formatDateTime(str(v.complianceVerifiedAt))}</Badge>
                    ) : v.complianceNote ? (
                      <Badge tone="warning">Flagged</Badge>
                    ) : (
                      <Badge tone="warning">Not verified</Badge>
                    )}
                  </div>
                ) : (
                  <span className="text-slate-400">Not required</span>
                )}
              </td>
              <td className={`${td} text-xs`}>
                {v.stallNumber ? (
                  <div>
                    <p className="font-semibold text-slate-900">
                      Stall {str(v.stallNumber)}
                      {v.expoZone ? ` • ${str(v.expoZone)}` : ""}
                    </p>
                    <p className="text-slate-500">{Number(v.paidStallOrders ?? 0) > 0 ? "Paid online" : "Allocated by admin"}</p>
                  </div>
                ) : (
                  <span className="text-slate-400">Not assigned</span>
                )}
                {refundDue > 0 ? <p className="mt-1 font-semibold text-amber-700">{refundDue} refund due</p> : null}
              </td>
              <td className={td}>
                <StatusBadge status={st === "stall_allocated" ? "APPROVED" : st} label={st === "stall_allocated" ? "stall allocated" : undefined} />
                {v.accountStatus === "SUSPENDED" ? <p className="mt-1 text-[11px] font-medium text-red-700">Account suspended</p> : null}
              </td>
              <td className={td}>
                <div className="flex flex-wrap gap-1.5">
                  {st === "pending" ? (
                    <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewApplicationAction("vendor", v.id, "approve"), `${biz} approved.`)}>
                      Approve
                    </Button>
                  ) : null}
                  {st !== "rejected" ? (
                    <Button type="button" size="sm" variant={st === "approved" ? "primary" : "secondary"} icon={LuStore} disabled={pending} onClick={() => setAllocating(v)}>
                      {v.stallNumber ? "Move stall" : "Allocate stall"}
                    </Button>
                  ) : null}
                  {(food || v.fssaiNumber || v.hasFssaiDocument) && st !== "rejected" ? (
                    v.complianceVerifiedAt ? (
                      <Button type="button" size="sm" variant="secondary" icon={LuFlag} disabled={pending} onClick={() => { setFlagging(v); setFlagNote(""); }}>
                        Flag FSSAI
                      </Button>
                    ) : (
                      <>
                        <Button type="button" size="sm" variant="secondary" icon={LuCheck} disabled={pending || (!v.fssaiNumber && !v.hasFssaiDocument)} onClick={() => run(() => adminVendorComplianceAction(v.id, true), `${biz}: FSSAI verified.`)}>
                          Verify FSSAI
                        </Button>
                        <Button type="button" size="sm" variant="secondary" icon={LuFlag} disabled={pending} onClick={() => { setFlagging(v); setFlagNote(""); }}>
                          Ask to fix
                        </Button>
                      </>
                    )
                  ) : null}
                  {st !== "rejected" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={LuX}
                      disabled={pending}
                      onClick={() =>
                        confirmRun(
                          `Reject ${biz}? Their account will be suspended${v.stallNumber ? `, stall ${str(v.stallNumber)} goes back on sale` : ""}${Number(v.paidStallOrders ?? 0) > 0 ? " and their stall payment will be listed under Stall Payments as refund due" : ""}.`,
                          () => adminReviewApplicationAction("vendor", v.id, "reject"),
                          `${biz} rejected.`,
                        )
                      }
                    >
                      Reject
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant="secondary" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewApplicationAction("vendor", v.id, "approve"), `${biz} re-approved.`)}>
                      Re-approve
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      {allocating ? <AllocateStallModal vendor={allocating} stalls={stalls} onClose={() => setAllocating(null)} /> : null}

      <Modal open={Boolean(flagging)} onClose={() => setFlagging(null)} title={flagging ? `Ask ${str(flagging.businessName)} to fix FSSAI` : "Flag FSSAI"} size="md">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!flagging) return;
            const id = flagging.id;
            run(() => adminVendorComplianceAction(id, false, flagNote.trim() || undefined), "Vendor asked to fix their FSSAI details.", () => setFlagging(null));
          }}
        >
          <Field htmlFor="flag-note" label="What should the vendor fix?" required hint="The vendor sees this on their Compliance page and in a notification.">
            <Textarea id="flag-note" rows={3} maxLength={300} required value={flagNote} onChange={(e) => setFlagNote(e.target.value)} placeholder="The certificate has expired. Please upload the renewed one." />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setFlagging(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={pending || !flagNote.trim()}>
              Send to vendor
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/** Allocate from the stall inventory (free stalls only) or add a new stall number with its fee. */
function AllocateStallModal({ vendor, stalls, onClose }: { vendor: VendorRow; stalls: ApiExpoStall[]; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const free = stalls.filter((s) => s.status !== "ALLOCATED" && !s.vendorId && !s.inCheckout);
  const current = stalls.find((s) => s.vendorId === vendor.id);
  const [choice, setChoice] = useState<string>(current?.stallNumber ?? free[0]?.stallNumber ?? NEW_STALL);
  const [newNumber, setNewNumber] = useState("");
  const [zone, setZone] = useState("Main Expo Hall");
  const [fee, setFee] = useState("5000");
  const [moveInSlot, setMoveInSlot] = useState(str(vendor.moveInSlot) || defaultMoveInLabel());
  const [notes, setNotes] = useState(str(vendor.adminNotes));
  const picked = stalls.find((s) => s.stallNumber === choice);
  const categoryClash = picked?.allowedCategory && picked.allowedCategory !== vendor.stallCategory;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const stallNumber = choice === NEW_STALL ? newNumber.trim() : choice;
    if (!stallNumber) return;
    const feeNum = Math.round(Number(fee));
    run(
      () =>
        adminAllocateVendorStallAction(vendor.id, {
          stallNumber,
          expoZone: choice === NEW_STALL ? zone.trim() || null : null,
          fee: choice === NEW_STALL && feeNum > 0 ? feeNum : undefined,
          moveInSlot: moveInSlot.trim() || null,
          adminNotes: notes.trim() || null,
        }),
      `Stall ${stallNumber} allocated to ${str(vendor.businessName)}. The vendor has been notified.`,
      onClose,
    );
  };

  return (
    <Modal open onClose={onClose} title={`Allocate stall — ${str(vendor.businessName)}`} size="md">
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-slate-600">
          Wants: {vendorCategoryLabel(str(vendor.stallCategory), str(vendor.categoryOther) || null)} • {str(vendor.stallSize)}
          {current ? ` • currently stall ${current.stallNumber} (it goes back on sale if you pick another)` : ""}
        </p>
        <Field htmlFor="al-stall" label="Stall" required hint="Only free stalls are listed: sold stalls and stalls in a vendor's checkout are excluded.">
          <Select id="al-stall" value={choice} onChange={(e) => setChoice(e.target.value)}>
            {current ? <option value={current.stallNumber}>Keep stall {current.stallNumber} ({current.expoZone})</option> : null}
            {free.map((s) => (
              <option key={s.id} value={s.stallNumber}>
                {s.stallNumber} — {s.expoZone} • {s.stallSize} • {formatINR(s.fee)}
                {s.allowedCategory ? ` • ${s.allowedCategory} only` : ""}
                {s.status === "DISABLED" ? " • disabled" : ""}
              </option>
            ))}
            <option value={NEW_STALL}>+ New stall number…</option>
          </Select>
        </Field>
        {categoryClash ? <p className="text-xs font-medium text-amber-700">Note: this stall is reserved for “{picked?.allowedCategory}”. You can still allocate it as an override.</p> : null}
        {choice === NEW_STALL ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field htmlFor="al-num" label="Stall number" required>
              <TextInput id="al-num" value={newNumber} maxLength={32} required onChange={(e) => setNewNumber(e.target.value)} placeholder="A-12" />
            </Field>
            <Field htmlFor="al-zone" label="Zone" required>
              <TextInput id="al-zone" value={zone} maxLength={64} required onChange={(e) => setZone(e.target.value)} />
            </Field>
            <Field htmlFor="al-fee" label="List price (₹)" required hint="Used if the stall is ever freed and sold.">
              <TextInput id="al-fee" type="number" min={1} step={1} value={fee} required onChange={(e) => setFee(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <Field htmlFor="al-slot" label="Move-in slot">
          <TextInput id="al-slot" value={moveInSlot} maxLength={80} onChange={(e) => setMoveInSlot(e.target.value)} />
        </Field>
        <Field htmlFor="al-notes" label="Coordinator notes (optional)" hint="The vendor sees these on My Stall & Move-in.">
          <Textarea id="al-notes" rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Gate 2 loading dock; 220V drop at pillar 3." />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={pending || (choice === NEW_STALL && !newNumber.trim())}>
            {pending ? "Saving..." : "Save & notify vendor"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================================================
 * /admin/expo-stalls — inventory
 * ============================================================================================== */

type StallFilter = "all" | "available" | "allocated" | "checkout" | "disabled";

function stallState(s: ApiExpoStall): Exclude<StallFilter, "all"> {
  if (s.vendorId || s.status === "ALLOCATED") return "allocated";
  if (s.status === "DISABLED") return "disabled";
  if (s.inCheckout) return "checkout";
  return "available";
}

const STATE_BADGE: Record<Exclude<StallFilter, "all">, { tone: "success" | "info" | "warning" | "neutral"; label: string }> = {
  available: { tone: "success", label: "On sale" },
  checkout: { tone: "warning", label: "Vendor paying now" },
  allocated: { tone: "info", label: "Booked" },
  disabled: { tone: "neutral", label: "Disabled" },
};

export function ExpoStallsSection({ stalls }: { stalls: ApiExpoStall[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [filter, setFilter] = useState<StallFilter>("all");
  const [search, setSearch] = useState("");
  const [releaseOpen, setReleaseOpen] = useState(false);

  const counts = useMemo(() => {
    const c = { all: stalls.length, available: 0, allocated: 0, checkout: 0, disabled: 0 };
    stalls.forEach((s) => (c[stallState(s)] += 1));
    return c;
  }, [stalls]);

  const shown = stalls.filter(
    (s) =>
      (filter === "all" || stallState(s) === filter) &&
      matches(search, s.stallNumber, s.expoZone, s.stallSize, s.allowedCategory ?? "", s.vendor?.businessName ?? "", s.vendor?.user?.email ?? ""),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter stalls">
          {(
            [
              ["all", `All (${counts.all})`],
              ["available", `On sale (${counts.available})`],
              ["checkout", `Being paid (${counts.checkout})`],
              ["allocated", `Booked (${counts.allocated})`],
              ["disabled", `Disabled (${counts.disabled})`],
            ] as Array<[StallFilter, string]>
          ).map(([value, label]) => (
            <ChoiceChip key={value} selected={filter === value} onClick={() => setFilter(value)}>
              {label}
            </ChoiceChip>
          ))}
        </div>
        <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={() => setReleaseOpen(true)}>
          Release stall numbers
        </Button>
      </div>
      <Toolbar search={search} onSearch={setSearch} placeholder="Search stall number, zone, vendor..." />

      <AdminTable caption="Expo stall inventory" columns={["Stall", "Zone, size & category", "Fee", "State", "Booked by", "Actions"]} empty="No stalls yet. Use “Release stall numbers” to put stalls on sale." isEmpty={shown.length === 0}>
        {shown.map((s) => {
          const state = stallState(s);
          const badge = STATE_BADGE[state];
          return (
            <tr key={s.id} className="hover:bg-slate-50/80">
              <td className={`${td} font-bold text-slate-900`}>{s.stallNumber}</td>
              <td className={`${td} text-xs text-slate-700`}>
                <p className="font-medium text-slate-900">
                  {s.expoZone} • {s.stallSize}
                </p>
                <p className="text-slate-500">
                  {s.allowedCategory ? `${vendorCategoryLabel(s.allowedCategory)} only` : "Any category"}
                  {s.moveInSlot ? ` • ${s.moveInSlot}` : ""}
                </p>
              </td>
              <td className={`${td} font-semibold text-slate-900`}>{formatINR(s.fee)}</td>
              <td className={td}>
                <Badge tone={badge.tone}>{badge.label}</Badge>
              </td>
              <td className={`${td} text-xs`}>
                {s.vendor ? (
                  <div>
                    <p className="font-semibold text-slate-900">{s.vendor.businessName}</p>
                    <p className="text-slate-500">{s.vendor.user?.email ?? vendorCategoryLabel(s.vendor.stallCategory, s.vendor.categoryOther)}</p>
                  </div>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </td>
              <td className={td}>
                <div className="flex flex-wrap gap-1.5">
                  {state === "allocated" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuUndo2}
                        disabled={pending}
                        onClick={() =>
                          confirmRun(
                            `Take stall ${s.stallNumber} back from ${s.vendor?.businessName ?? "the vendor"} and REFUND their stall payment? The stall goes back on sale and the payment is listed under Stall Payments as refund due.`,
                            () => adminUnassignStallAction(s.id, true, "Cancelled by the organisers"),
                            `Stall ${s.stallNumber} taken back; refund listed under Stall Payments.`,
                          )
                        }
                      >
                        Take back + refund
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          confirmRun(
                            `Take stall ${s.stallNumber} back WITHOUT a refund (e.g. you will move the vendor's payment to another stall)? The stall goes back on sale.`,
                            () => adminUnassignStallAction(s.id, false),
                            `Stall ${s.stallNumber} taken back.`,
                          )
                        }
                      >
                        Take back
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending || state === "checkout"}
                        title={state === "checkout" ? "A vendor is paying for this stall right now" : undefined}
                        onClick={() =>
                          run(
                            () => adminUpdateExpoStallStatusAction(s.id, s.status === "DISABLED" ? "AVAILABLE" : "DISABLED"),
                            `Stall ${s.stallNumber} ${s.status === "DISABLED" ? "put back on sale" : "disabled"}.`,
                          )
                        }
                      >
                        {s.status === "DISABLED" ? "Enable" : "Disable"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuTrash2}
                        disabled={pending || state === "checkout"}
                        onClick={() => confirmRun(`Delete stall ${s.stallNumber}? Past payments for it are kept.`, () => adminDeleteExpoStallAction(s.id), `Stall ${s.stallNumber} deleted.`)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      {releaseOpen ? <ReleaseStallsModal onClose={() => setReleaseOpen(false)} /> : null}
    </div>
  );
}

function ReleaseStallsModal({ onClose }: { onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [numbers, setNumbers] = useState("");
  const [zone, setZone] = useState("Main Expo Hall");
  const [size, setSize] = useState<string>(VENDOR_STALL_SIZE_OPTIONS[0][0]);
  const [category, setCategory] = useState("");
  const [fee, setFee] = useState("5000");
  const [moveIn, setMoveIn] = useState(defaultMoveInLabel());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const parsed = numbers.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const feeNum = Math.round(Number(fee));
    if (parsed.length === 0) return setError("Enter at least one stall number.");
    if (parsed.some((n) => n.length > 32)) return setError("Stall numbers can be at most 32 characters.");
    if (!Number.isFinite(feeNum) || feeNum < 1) return setError("Enter a fee of at least ₹1.");
    setError("");
    run(
      () =>
        adminReleaseExpoStallsAction({
          stallNumbers: parsed,
          expoZone: zone.trim() || "Main Expo Hall",
          stallSize: size,
          allowedCategory: category || null,
          fee: feeNum,
          moveInSlot: moveIn.trim() || null,
          notes: notes.trim() || null,
        }),
      `Released ${parsed.length} stall number(s). Approved vendors without a stall have been notified.`,
      onClose,
    );
  };

  return (
    <Modal open onClose={onClose} title="Release stall numbers" size="md">
      <form onSubmit={submit} className="space-y-3">
        {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
        <Field htmlFor="rs-nums" label={`Stall numbers${parsed.length ? ` (${parsed.length})` : ""}`} required hint="Separate with commas, spaces or new lines. Numbers already in the inventory are skipped.">
          <Textarea id="rs-nums" rows={2} value={numbers} onChange={(e) => setNumbers(e.target.value)} required placeholder="A-01, A-02, A-03" />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="rs-zone" label="Zone" required>
            <TextInput id="rs-zone" value={zone} maxLength={64} required onChange={(e) => setZone(e.target.value)} placeholder="Main Expo Hall / Food Court" />
          </Field>
          <Field htmlFor="rs-size" label="Stall size" required>
            <Select id="rs-size" value={size} onChange={(e) => setSize(e.target.value)}>
              {VENDOR_STALL_SIZE_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="rs-fee" label="Fee incl. GST (₹)" required hint="Vendors pay this online to book.">
            <TextInput id="rs-fee" type="number" min={1} step={1} value={fee} required onChange={(e) => setFee(e.target.value)} />
          </Field>
          <Field htmlFor="rs-cat" label="Reserved for category">
            <Select id="rs-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Any category</option>
              {VENDOR_CATEGORY_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field htmlFor="rs-slot" label="Move-in slot">
          <TextInput id="rs-slot" value={moveIn} maxLength={80} onChange={(e) => setMoveIn(e.target.value)} />
        </Field>
        <Field htmlFor="rs-notes" label="What the stall includes (optional)">
          <Textarea id="rs-notes" rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="1 table, 2 chairs, fascia board, 220V socket." />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={pending || parsed.length === 0}>
            {pending ? "Releasing..." : "Release stalls"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================================================
 * /admin/stall-payments — payments and refunds
 * ============================================================================================== */

type OrderFilter = "REFUND_DUE" | "PAID" | "REFUNDED" | "all";
const ORDER_TONE: Record<string, "success" | "warning" | "info" | "neutral"> = { PAID: "success", REFUND_DUE: "warning", REFUNDED: "info" };

export function StallPaymentsSection({ orders }: { orders: ApiAdminStallOrder[] }) {
  const due = orders.filter((o) => o.status === "REFUND_DUE").length;
  const [filter, setFilter] = useState<OrderFilter>(due > 0 ? "REFUND_DUE" : "all");
  const [search, setSearch] = useState("");
  const [refunding, setRefunding] = useState<ApiAdminStallOrder | null>(null);

  const totals = useMemo(() => {
    const paid = orders.filter((o) => o.status === "PAID");
    return {
      collected: paid.reduce((n, o) => n + o.amount, 0),
      gst: paid.reduce((n, o) => n + o.gstAmount, 0),
      dueAmount: orders.filter((o) => o.status === "REFUND_DUE").reduce((n, o) => n + o.amount, 0),
    };
  }, [orders]);

  const shown = orders.filter(
    (o) =>
      (filter === "all" || o.status === filter) &&
      matches(search, o.receipt, o.stallNumber ?? "", o.businessName ?? o.vendor?.businessName ?? "", o.payerEmail ?? "", o.providerPaymentId ?? "", o.providerOrderId),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-card border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stall fees collected</p>
          <p className="text-xl font-extrabold text-slate-900">{formatINR(totals.collected)}</p>
          <p className="text-xs text-slate-500">incl. GST {formatINR(totals.gst)}</p>
        </div>
        <div className={`rounded-card border p-4 ${due ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Refunds to make</p>
          <p className="text-xl font-extrabold text-slate-900">{due}</p>
          <p className="text-xs text-slate-500">{formatINR(totals.dueAmount)}</p>
        </div>
        <div className="rounded-card border border-slate-200 bg-white p-4 text-xs text-slate-600">
          Refund in the Razorpay dashboard (Payments → find the payment ID → Refund), then record it here with the refund ID. The vendor is notified.
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter payments">
        {(
          [
            ["REFUND_DUE", `Refund due (${due})`],
            ["PAID", `Paid (${orders.filter((o) => o.status === "PAID").length})`],
            ["REFUNDED", `Refunded (${orders.filter((o) => o.status === "REFUNDED").length})`],
            ["all", `All (${orders.length})`],
          ] as Array<[OrderFilter, string]>
        ).map(([value, label]) => (
          <ChoiceChip key={value} selected={filter === value} onClick={() => setFilter(value)}>
            {label}
          </ChoiceChip>
        ))}
      </div>
      <Toolbar search={search} onSearch={setSearch} placeholder="Search receipt, stall, vendor, payment ID..." />

      <AdminTable caption="Stall payments" columns={["Receipt", "Vendor", "Stall", "Amount", "Payment", "Status", "Actions"]} empty="No stall payments match this filter." isEmpty={shown.length === 0}>
        {shown.map((o) => (
          <tr key={o.id} className="hover:bg-slate-50/80">
            <td className={`${td} text-xs`}>
              <p className="font-semibold text-slate-900">{o.receipt}</p>
              <p className="text-slate-500">{o.paidAt ? formatDateTime(o.paidAt) : formatDateTime(o.createdAt)}</p>
            </td>
            <td className={`${td} text-xs`}>
              <p className="font-semibold text-slate-900">{o.vendor?.businessName ?? o.businessName ?? "Deleted vendor"}</p>
              <p className="text-slate-500">{o.vendor?.user?.email ?? o.payerEmail ?? "—"}</p>
            </td>
            <td className={`${td} text-xs`}>
              {o.stall ? `${o.stall.stallNumber} • ${o.stall.expoZone}` : o.stallNumber ? `${o.stallNumber} (deleted)` : "—"}
            </td>
            <td className={`${td} text-xs`}>
              <p className="font-semibold text-slate-900">{formatINR(o.amount)}</p>
              <p className="text-slate-500">GST {formatINR(o.gstAmount)}</p>
            </td>
            <td className={`${td} text-xs`}>
              <p className="font-mono text-slate-800">{o.providerPaymentId ?? "—"}</p>
              <p className="text-slate-500">{o.method ?? "Razorpay"}</p>
            </td>
            <td className={`${td} text-xs`}>
              <Badge tone={ORDER_TONE[o.status] ?? "neutral"}>{STALL_ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
              {o.failureReason && o.status !== "PAID" ? <p className="mt-1 max-w-[16rem] text-slate-600">{o.failureReason}</p> : null}
              {o.status === "REFUNDED" ? <p className="mt-1 text-slate-500">Ref {o.refundReference}</p> : null}
            </td>
            <td className={td}>
              {o.status === "REFUND_DUE" ? (
                <Button type="button" size="sm" variant="primary" icon={LuReceipt} onClick={() => setRefunding(o)}>
                  Record refund
                </Button>
              ) : null}
            </td>
          </tr>
        ))}
      </AdminTable>

      {refunding ? <RefundModal order={refunding} onClose={() => setRefunding(null)} /> : null}
    </div>
  );
}

function RefundModal({ order, onClose }: { order: ApiAdminStallOrder; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  return (
    <Modal open onClose={onClose} title={`Record refund — ${formatINR(order.amount)}`} size="md">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!reference.trim()) return;
          run(() => adminRefundStallOrderAction(order.id, reference.trim(), note.trim() || undefined), "Refund recorded. The vendor has been notified.", onClose);
        }}
      >
        <p className="text-xs text-slate-600">
          Payment <span className="font-mono">{order.providerPaymentId}</span> by {order.vendor?.businessName ?? order.businessName ?? "vendor"}. Refund it in the Razorpay dashboard first.
        </p>
        <Field htmlFor="rf-ref" label="Razorpay refund ID (or bank reference)" required>
          <TextInput id="rf-ref" value={reference} maxLength={80} required onChange={(e) => setReference(e.target.value)} placeholder="rfnd_..." />
        </Field>
        <Field htmlFor="rf-note" label="Note (optional)">
          <Textarea id="rf-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={pending || !reference.trim()}>
            Mark refunded
          </Button>
        </div>
      </form>
    </Modal>
  );
}
