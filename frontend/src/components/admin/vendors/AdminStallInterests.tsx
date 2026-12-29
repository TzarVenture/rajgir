"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCheck, LuClock, LuMessageSquare, LuX } from "react-icons/lu";
import { reviewStallInterestAction, reviewVendorAppealAction } from "@/app/actions/vendorOps";
import type { ApiExpoStall, ApiStallInterest, ApiVendorStallAppeal } from "@/lib/api";
import {
  APPEAL_STATUS_LABEL,
  APPEAL_STATUS_TONE,
  STALL_INTEREST_STATUS_LABEL,
  STALL_INTEREST_STATUS_TONE,
  priceRangeLabel,
  vendorCategoryLabel,
} from "@/lib/vendors";
import { Badge, Button, ChoiceChip, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "");

export function AdminStallInterests({
  interests,
  stalls,
}: {
  interests: ApiStallInterest[];
  stalls: ApiExpoStall[];
}) {
  const router = useRouter();
  const [stallFilter, setStallFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{ interest: ApiStallInterest; decision: "APPROVE" | "CHANGES" | "REJECT" } | null>(null);
  const [note, setNote] = useState("");

  const shown = useMemo(
    () =>
      interests.filter((i) => {
        if (stallFilter !== "ALL" && i.stallId !== stallFilter) return false;
        if (statusFilter === "ACTIVE") return i.status === "PENDING" || i.status === "APPROVED";
        if (statusFilter !== "ALL" && i.status !== statusFilter) return false;
        return true;
      }),
    [interests, stallFilter, statusFilter],
  );

  const runDecision = async () => {
    if (!decisionTarget || busyId) return;
    setBusyId(decisionTarget.interest.id);
    setError(null);
    setNotice(null);
    const res = await reviewStallInterestAction(decisionTarget.interest.id, decisionTarget.decision, note);
    setBusyId(null);
    if (!res.success) {
      setError(res.error ?? "Could not update interest.");
      return;
    }
    setNotice(
      decisionTarget.decision === "APPROVE"
        ? `Approved ${decisionTarget.interest.vendor?.businessName ?? "vendor"} for Stall ${decisionTarget.interest.stall?.stallNumber ?? ""} (12-hour payment window started).`
        : decisionTarget.decision === "CHANGES"
          ? "Changes requested — vendor has been notified."
          : "Interest rejected.",
    );
    setDecisionTarget(null);
    setNote("");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone="success" title="Updated">
          {notice}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" title="Action failed">
          {error}
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <ChoiceChip selected={statusFilter === "ACTIVE"} onClick={() => setStatusFilter("ACTIVE")}>
            Active ({interests.filter((i) => i.status === "PENDING" || i.status === "APPROVED").length})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "PENDING"} onClick={() => setStatusFilter("PENDING")}>
            Pending ({interests.filter((i) => i.status === "PENDING").length})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "APPROVED"} onClick={() => setStatusFilter("APPROVED")}>
            Approved ({interests.filter((i) => i.status === "APPROVED").length})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "CONFIRMED"} onClick={() => setStatusFilter("CONFIRMED")}>
            Confirmed ({interests.filter((i) => i.status === "CONFIRMED").length})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "ALL"} onClick={() => setStatusFilter("ALL")}>
            All ({interests.length})
          </ChoiceChip>
        </div>

        <div className="w-full sm:w-64">
          <Select value={stallFilter} onChange={(e) => setStallFilter(e.target.value)} aria-label="Filter by stall">
            <option value="ALL">All stalls</option>
            {stalls.map((s) => (
              <option key={s.id} value={s.id}>
                Stall {s.stallNumber} — {s.expoZone} ({interests.filter((i) => i.stallId === s.id && (i.status === "PENDING" || i.status === "APPROVED")).length} active)
              </option>
            ))}
          </Select>
        </div>
      </div>

      {shown.length === 0 ? (
        <Notice tone="info" title="No stall interest requests found">
          When approved vendors click &quot;I&apos;m interested&quot; on a stall, their requests and selected products appear here for comparison.
        </Notice>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-charcoal-200 bg-white">
          <table className="min-w-full divide-y divide-charcoal-200 text-sm">
            <thead className="bg-surface-soft text-left text-xs font-semibold uppercase tracking-wide text-charcoal-600">
              <tr>
                <th className="px-4 py-3">Stall</th>
                <th className="px-4 py-3">Vendor &amp; Other Applications</th>
                <th className="px-4 py-3">Selected Products</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {shown.map((i) => {
                const canApprove = i.status === "PENDING";
                const canReject = i.status === "PENDING" || i.status === "APPROVED";
                return (
                  <tr key={i.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-bold text-charcoal-900">Stall {i.stall?.stallNumber ?? "—"}</p>
                      <p className="text-xs text-charcoal-500">{i.stall?.expoZone}</p>
                      {i.stall?.raceCategory ? (
                        <p className="text-[11px] font-medium text-brand-red">{i.stall.raceCategory.distance}</p>
                      ) : null}
                      <p className="mt-0.5 text-xs font-semibold text-charcoal-700">₹{(i.stall?.fee ?? 0).toLocaleString("en-IN")}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/vendors/${i.vendorId}`} className="font-semibold text-charcoal-900 hover:underline">
                        {i.vendor?.businessName ?? "Vendor"}
                      </Link>
                      <p className="text-xs text-charcoal-500">{vendorCategoryLabel(i.vendor?.stallCategory, i.vendor?.categoryOther)}</p>
                      {i.vendor?.complianceVerifiedAt ? (
                        <Badge tone="success">FSSAI verified</Badge>
                      ) : i.vendor?.fssaiNumber ? (
                        <Badge tone="info">FSSAI provided</Badge>
                      ) : null}
                      {i.ownedStallNumbers && i.ownedStallNumbers.length > 0 ? (
                        <p className="mt-1 text-xs text-emerald-700">Owns: {i.ownedStallNumbers.join(", ")}</p>
                      ) : null}
                      {i.otherAppliedStalls && i.otherAppliedStalls.length > 0 ? (
                        <p className="mt-1 text-xs text-amber-800">
                          Also applied to: {i.otherAppliedStalls.map((o) => `Stall ${o.stallNumber} (${o.status})`).join(", ")}
                        </p>
                      ) : null}
                      {i.vendorNote ? <p className="mt-1 text-xs italic text-charcoal-600">&ldquo;{i.vendorNote}&rdquo;</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      <ul className="space-y-1 text-xs text-charcoal-800">
                        {(i.productSnapshot ?? []).map((p) => (
                          <li key={p.id}>
                            <span className="font-medium">{p.name}</span>
                            {priceRangeLabel(p.priceMin, p.priceMax) ? (
                              <span className="ml-1 text-charcoal-500">({priceRangeLabel(p.priceMin, p.priceMax)})</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={STALL_INTEREST_STATUS_TONE[i.status] ?? "neutral"}>
                        {STALL_INTEREST_STATUS_LABEL[i.status] ?? i.status}
                      </Badge>
                      {i.status === "APPROVED" && i.paymentExpiresAt ? (
                        <p className="mt-1 text-[11px] text-amber-800">
                          <LuClock className="mr-1 inline h-3 w-3" aria-hidden />
                          Due {when(i.paymentExpiresAt)}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[11px] text-charcoal-500">Sent {when(i.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canApprove ? (
                          <Button type="button" size="sm" variant="primary" icon={LuCheck} onClick={() => setDecisionTarget({ interest: i, decision: "APPROVE" })}>
                            Approve (12h)
                          </Button>
                        ) : null}
                        {canReject ? (
                          <>
                            <Button type="button" size="sm" variant="secondary" icon={LuMessageSquare} onClick={() => setDecisionTarget({ interest: i, decision: "CHANGES" })}>
                              Ask for changes
                            </Button>
                            <Button type="button" size="sm" variant="secondary" icon={LuX} onClick={() => setDecisionTarget({ interest: i, decision: "REJECT" })}>
                              Reject
                            </Button>
                          </>
                        ) : null}
                        <Link
                          href={`/admin/vendors/${i.vendorId}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-charcoal-200 px-2.5 py-1.5 text-xs font-semibold text-charcoal-700 hover:bg-charcoal-50"
                        >
                          <LuMessageSquare className="h-3.5 w-3.5" aria-hidden />
                          Details
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={decisionTarget !== null}
        onClose={() => setDecisionTarget(null)}
        title={
          decisionTarget?.decision === "APPROVE"
            ? `Approve ${decisionTarget.interest.vendor?.businessName ?? "vendor"} for Stall ${decisionTarget.interest.stall?.stallNumber ?? ""}?`
            : decisionTarget?.decision === "CHANGES"
              ? `Ask ${decisionTarget.interest.vendor?.businessName ?? "vendor"} for changes`
              : "Reject stall interest?"
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDecisionTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={runDecision}
              loading={busyId !== null}
              disabled={busyId !== null || (decisionTarget?.decision === "CHANGES" && !note.trim())}
            >
              {decisionTarget?.decision === "APPROVE"
                ? "Approve & start 12h window"
                : decisionTarget?.decision === "CHANGES"
                  ? "Send change request"
                  : "Reject"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {decisionTarget?.decision === "APPROVE" ? (
            <p className="text-sm text-charcoal-700">
              Only one vendor can be approved per stall at a time. The vendor will be notified and given <strong>12 hours</strong> to pay. Other interested vendors remain pending until payment completes.
            </p>
          ) : decisionTarget?.decision === "CHANGES" ? (
            <p className="text-sm text-charcoal-700">
              Tell the vendor what needs to be changed in their products or application. The request stays open so they can update their products without losing their place.
            </p>
          ) : (
            <p className="text-sm text-charcoal-700">The vendor will be notified that this interest request was not approved.</p>
          )}
          <Field label={decisionTarget?.decision === "CHANGES" ? "What should the vendor change?" : "Note to vendor (optional)"} htmlFor="interest-decision-note" required={decisionTarget?.decision === "CHANGES"}>
            <Textarea id="interest-decision-note" rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

export function AdminVendorAppeals({ appeals }: { appeals: ApiVendorStallAppeal[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{ appeal: ApiVendorStallAppeal; decision: "APPROVE" | "REJECT" } | null>(null);
  const [approvedLimit, setApprovedLimit] = useState("");
  const [note, setNote] = useState("");

  const decide = async () => {
    if (!target || busyId) return;
    setBusyId(target.appeal.id);
    setError(null);
    const res = await reviewVendorAppealAction(
      target.appeal.id,
      target.decision,
      target.decision === "APPROVE" ? Number(approvedLimit || target.appeal.requestedLimit) : undefined,
      note,
    );
    setBusyId(null);
    if (!res.success) {
      setError(res.error ?? "Could not review appeal.");
      return;
    }
    setTarget(null);
    setNote("");
    router.refresh();
  };

  if (appeals.length === 0) {
    return (
      <Notice tone="info" title="No extra-stall appeals">
        When a vendor asks for permission to apply for more than 2 stalls, their appeal appears here.
      </Notice>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <Notice tone="error" title="Action failed">
          {error}
        </Notice>
      ) : null}

      <ul className="space-y-3">
        {appeals.map((a) => (
          <li key={a.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/vendors/${a.vendorId}`} className="font-semibold text-charcoal-900 hover:underline">
                    {a.vendor?.businessName ?? "Vendor"}
                  </Link>
                  <Badge tone={APPEAL_STATUS_TONE[a.status] ?? "neutral"}>{APPEAL_STATUS_LABEL[a.status] ?? a.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-charcoal-600">
                  Current limit: {a.vendor?.maxStallLimit ?? 2} → Requested: <strong>{a.requestedLimit} stalls</strong>
                </p>
                <p className="mt-1 text-sm text-charcoal-800">{a.reason}</p>
                {a.adminNote ? <p className="mt-1 text-xs text-charcoal-500">Admin note: {a.adminNote}</p> : null}
              </div>
              {a.status === "PENDING" ? (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={LuCheck}
                    onClick={() => {
                      setApprovedLimit(String(a.requestedLimit));
                      setTarget({ appeal: a, decision: "APPROVE" });
                    }}
                  >
                    Approve
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={LuX} onClick={() => setTarget({ appeal: a, decision: "REJECT" })}>
                    Reject
                  </Button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target?.decision === "APPROVE" ? "Approve extra-stall appeal" : "Reject extra-stall appeal"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={decide} loading={busyId !== null} disabled={busyId !== null}>
              Confirm
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {target?.decision === "APPROVE" ? (
            <Field label="Approved stall limit" htmlFor="appeal-approved-limit">
              <TextInput id="appeal-approved-limit" inputMode="numeric" value={approvedLimit} onChange={(e) => setApprovedLimit(e.target.value.replace(/\D/g, ""))} />
            </Field>
          ) : null}
          <Field label="Note to vendor (optional)" htmlFor="appeal-admin-note">
            <Textarea id="appeal-admin-note" rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
