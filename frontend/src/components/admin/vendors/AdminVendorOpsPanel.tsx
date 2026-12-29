"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuArrowRightLeft, LuCheck, LuFilePlus2, LuX } from "react-icons/lu";
import {
  moveVendorStallAction,
  requestVendorDocumentAction,
  reviewVendorDocumentAction,
  setVendorStallLimitAction,
} from "@/app/actions/vendorOps";
import type { ApiExpoStall, ApiVendorDocumentRequest } from "@/lib/api";
import { DOC_REQUEST_STATUS_LABEL, DOC_REQUEST_STATUS_TONE } from "@/lib/vendors";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";

export function AdminVendorOpsPanel({
  vendorId,
  maxStallLimit = 2,
  ownedStalls,
  availableStalls,
  documentRequests,
}: {
  vendorId: string;
  maxStallLimit?: number;
  ownedStalls: ApiExpoStall[];
  availableStalls: ApiExpoStall[];
  documentRequests: ApiVendorDocumentRequest[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [limitVal, setLimitVal] = useState(String(maxStallLimit));
  const [limitNote, setLimitNote] = useState("");

  // Request document state
  const [docOpen, setDocOpen] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docDesc, setDocDesc] = useState("");

  // Move stall state
  const [moveFrom, setMoveFrom] = useState<ApiExpoStall | null>(null);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [moveReason, setMoveReason] = useState("");

  const submitDocRequest = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await requestVendorDocumentAction(vendorId, docTitle, docDesc);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not request document.");
    setNotice(`Requested "${docTitle}" from the vendor.`);
    setDocOpen(false);
    setDocTitle("");
    setDocDesc("");
    router.refresh();
  };

  const reviewDoc = async (requestId: string, decision: "VERIFY" | "REJECT") => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await reviewVendorDocumentAction(requestId, decision);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not review document.");
    setNotice(decision === "VERIFY" ? "Document verified." : "Document rejected (vendor notified to re-upload).");
    router.refresh();
  };

  const submitMove = async () => {
    if (!moveFrom || !moveTargetId || busy) return;
    setBusy(true);
    setError(null);
    const res = await moveVendorStallAction(vendorId, moveFrom.id, moveTargetId, moveReason);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not move stall.");
    setNotice(`Moved stall ${res.data?.fromStallNumber} → ${res.data?.toStallNumber} (no new payment).`);
    setMoveFrom(null);
    setMoveTargetId("");
    setMoveReason("");
    router.refresh();
  };

  const saveStallLimit = async () => {
    const n = Math.round(Number(limitVal));
    if (busy || !Number.isInteger(n) || n < 1 || n > 50) return setError("Enter a stall limit between 1 and 50.");
    setBusy(true);
    setError(null);
    const res = await setVendorStallLimitAction(vendorId, n, limitNote);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not update stall limit.");
    setNotice(`Stall limit updated to ${n}. Vendor has been notified.`);
    setLimitNote("");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone="success" title="Done">
          {notice}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" title="Error">
          {error}
        </Notice>
      ) : null}

      <div className="rounded-xl border border-charcoal-200 bg-white p-4">
        <h3 className="text-sm font-bold text-charcoal-900">Stall allocation limit (currently {maxStallLimit})</h3>
        <p className="mt-0.5 text-xs text-charcoal-500">Directly change how many active interests + booked stalls this vendor can hold (e.g., 2 → 4 → 10). The vendor is notified automatically.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-28">
            <Field label="Max stalls" htmlFor="vendor-max-stalls">
              <TextInput id="vendor-max-stalls" inputMode="numeric" value={limitVal} onChange={(e) => setLimitVal(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
          <div className="min-w-[200px] flex-1">
            <Field label="Note to vendor (optional)" htmlFor="vendor-limit-note">
              <TextInput id="vendor-limit-note" value={limitNote} maxLength={300} onChange={(e) => setLimitNote(e.target.value)} placeholder="e.g. Approved extra counters for drinks" />
            </Field>
          </div>
          <Button type="button" size="sm" variant="primary" disabled={busy} onClick={saveStallLimit}>
            Save limit
          </Button>
        </div>
      </div>

      {ownedStalls.length > 0 ? (
        <div className="rounded-xl border border-charcoal-200 bg-white p-4">
          <h3 className="text-sm font-bold text-charcoal-900">Confirmed stalls ({ownedStalls.length})</h3>
          <ul className="mt-3 space-y-2">
            {ownedStalls.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-soft px-3 py-2 text-sm">
                <div>
                  <span className="font-bold text-charcoal-900">Stall {s.stallNumber}</span>
                  <span className="ml-2 text-xs text-charcoal-600">
                    {s.expoZone} · {s.stallSize}
                    {s.raceCategory ? ` · ${s.raceCategory.distance}` : ""}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={LuArrowRightLeft}
                  onClick={() => {
                    setMoveFrom(s);
                    setMoveTargetId("");
                    setMoveReason("");
                  }}
                >
                  Move stall
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rounded-xl border border-charcoal-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-charcoal-900">Requested documents ({documentRequests.length})</h3>
          <Button type="button" size="sm" variant="secondary" icon={LuFilePlus2} onClick={() => setDocOpen(true)}>
            Request document
          </Button>
        </div>

        {documentRequests.length === 0 ? (
          <p className="mt-2 text-xs text-charcoal-500">Request FSSAI copies, trade licences, or ID proofs anytime (before or after approval).</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {documentRequests.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-charcoal-100 bg-surface-soft px-3 py-2 text-sm">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-charcoal-900">{d.title}</span>
                    <Badge tone={DOC_REQUEST_STATUS_TONE[d.status] ?? "neutral"}>{DOC_REQUEST_STATUS_LABEL[d.status] ?? d.status}</Badge>
                  </div>
                  {d.description ? <p className="text-xs text-charcoal-600">{d.description}</p> : null}
                  {d.docFilename ? <p className="text-xs text-charcoal-500">File: {d.docFilename}</p> : null}
                </div>
                {d.status === "UPLOADED" ? (
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="primary" icon={LuCheck} disabled={busy} onClick={() => reviewDoc(d.id, "VERIFY")}>
                      Verify
                    </Button>
                    <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={busy} onClick={() => reviewDoc(d.id, "REJECT")}>
                      Reject
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={docOpen}
        onClose={() => setDocOpen(false)}
        title="Request a document from vendor"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDocOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={submitDocRequest} loading={busy} disabled={busy || docTitle.trim().length < 2}>
              Send request
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="Document title" htmlFor="req-doc-title" required>
            <TextInput id="req-doc-title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="e.g. Valid FSSAI Certificate 2026–27" />
          </Field>
          <Field label="Instructions (optional)" htmlFor="req-doc-desc">
            <Textarea id="req-doc-desc" rows={2} value={docDesc} onChange={(e) => setDocDesc(e.target.value)} placeholder="PDF, JPEG or PNG up to 5 MB." />
          </Field>
        </div>
      </Modal>

      <Modal
        open={moveFrom !== null}
        onClose={() => setMoveFrom(null)}
        title={`Move vendor from Stall ${moveFrom?.stallNumber ?? ""}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMoveFrom(null)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={submitMove} loading={busy} disabled={busy || !moveTargetId}>
              Move without new payment
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-charcoal-600">
            The vendor&apos;s paid order and confirmed interest move to the new stall automatically. No new payment is charged.
          </p>
          <Field label="Target available stall" htmlFor="move-target" required>
            <Select id="move-target" value={moveTargetId} onChange={(e) => setMoveTargetId(e.target.value)}>
              <option value="">Choose available stall...</option>
              {availableStalls
                .filter((s) => s.status === "AVAILABLE" && !s.vendorId && s.id !== moveFrom?.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    Stall {s.stallNumber} — {s.expoZone} ({s.stallSize})
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Reason (optional)" htmlFor="move-reason">
            <Textarea id="move-reason" rows={2} value={moveReason} onChange={(e) => setMoveReason(e.target.value)} placeholder="e.g. Layout update near East Gate" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
