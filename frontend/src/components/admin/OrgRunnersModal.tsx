"use client";

import { useEffect, useMemo, useState } from "react";
import { LuSearch, LuUsers } from "react-icons/lu";
import {
  adminGetGroupRunnersAction,
  adminUpdateGroupQuotaAction,
  adminUpdateGroupStatusAction,
} from "@/app/actions/adminOps";
import type { ApiAdminGroupRunnersResponse } from "@/lib/api";
import { Badge, Button, ChoiceChip, Modal, Notice, TextInput } from "@/components/ui";

function OrgRunnersBody({
  orgUserId,
  onTitleChange,
}: {
  orgUserId: string;
  onTitleChange: (name: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [quotaInput, setQuotaInput] = useState("");
  const [data, setData] = useState<ApiAdminGroupRunnersResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "NOT_ENTERED" | "PAYMENT_PENDING" | "PAID">("ALL");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminGetGroupRunnersAction(orgUserId)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) setError(res.error);
        else {
          setData(res.data);
          setQuotaInput(String(res.data.organisation.maxRunnerQuota));
          onTitleChange(res.data.organisation.name);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load runners for this organisation.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orgUserId, onTitleChange]);

  const handleSaveQuota = async () => {
    if (!data) return;
    const next = Number.parseInt(quotaInput, 10);
    if (!Number.isInteger(next) || next < 1 || next > 5000) {
      setActionMsg({ tone: "error", text: "Enter a whole number between 1 and 5000." });
      return;
    }
    setSaving(true);
    setActionMsg(null);
    const res = await adminUpdateGroupQuotaAction(orgUserId, next);
    setSaving(false);
    if (!res.success) {
      setActionMsg({ tone: "error", text: res.error ?? "Action failed." });
      return;
    }
    setData({ ...data, organisation: { ...data.organisation, maxRunnerQuota: next } });
    setActionMsg({ tone: "success", text: `Runner limit updated to ${next} and organisation notified.` });
  };

  const handleToggleStatus = async () => {
    if (!data) return;
    const nextStatus = data.organisation.accountStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    setSaving(true);
    setActionMsg(null);
    const res = await adminUpdateGroupStatusAction(orgUserId, nextStatus);
    setSaving(false);
    if (!res.success) {
      setActionMsg({ tone: "error", text: res.error ?? "Action failed." });
      return;
    }
    setData({ ...data, organisation: { ...data.organisation, accountStatus: nextStatus } });
    setActionMsg({
      tone: "success",
      text: nextStatus === "SUSPENDED" ? "Organisation suspended and notified." : "Organisation reactivated and notified.",
    });
  };

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.runners
      .filter((r) => (statusFilter === "ALL" ? true : r.entryStatus === statusFilter))
      .filter((r) =>
        !q ? true : `${r.fullName} ${r.email} ${r.phone ?? ""} ${r.registrationNumber ?? ""} ${r.distance ?? ""} ${r.bibNumber ?? ""}`.toLowerCase().includes(q),
      );
  }, [data, statusFilter, query]);

  if (loading) return <p className="py-6 text-center text-sm text-charcoal-500">Loading runners...</p>;
  if (error) {
    return (
      <Notice tone="error" title="Could not load runners">
        {error}
      </Notice>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-4">
      {actionMsg ? (
        <Notice tone={actionMsg.tone === "success" ? "success" : "error"} title={actionMsg.tone === "success" ? "Updated" : "Action failed"}>
          {actionMsg.text}
        </Notice>
      ) : null}

      {/* Admin direct controls: quota override & suspend/reactivate */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-charcoal-200 bg-white px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="admin-org-quota" className="font-semibold text-charcoal-700">
            Max quota:
          </label>
          <input
            id="admin-org-quota"
            type="number"
            min={1}
            max={5000}
            value={quotaInput}
            onChange={(e) => setQuotaInput(e.target.value)}
            className="w-20 rounded-lg border border-charcoal-300 px-2 py-1 text-xs font-semibold text-charcoal-900"
          />
          <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={handleSaveQuota}>
            Save quota
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={data.organisation.accountStatus === "SUSPENDED" ? "error" : "success"}>
            {data.organisation.accountStatus}
          </Badge>
          <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={handleToggleStatus}>
            {data.organisation.accountStatus === "SUSPENDED" ? "Reactivate" : "Suspend"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-charcoal-200 bg-charcoal-50/70 px-3.5 py-2.5 text-xs text-charcoal-700">
        <span className="inline-flex items-center gap-1.5 font-semibold text-charcoal-900">
          <LuUsers className="h-4 w-4 text-brand-red" aria-hidden />
          {data.summary.total} / {data.organisation.maxRunnerQuota} quota used
        </span>
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Not entered: {data.summary.notEntered}</Badge>
          {data.summary.paymentPending > 0 ? (
            <Badge tone="warning">Pending: {data.summary.paymentPending}</Badge>
          ) : null}
          <Badge tone="success">Paid: {data.summary.paid}</Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <ChoiceChip selected={statusFilter === "ALL"} onClick={() => setStatusFilter("ALL")}>
            All ({data.summary.total})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "NOT_ENTERED"} onClick={() => setStatusFilter("NOT_ENTERED")}>
            Not entered ({data.summary.notEntered})
          </ChoiceChip>
          {data.summary.paymentPending > 0 ? (
            <ChoiceChip selected={statusFilter === "PAYMENT_PENDING"} onClick={() => setStatusFilter("PAYMENT_PENDING")}>
              Pending ({data.summary.paymentPending})
            </ChoiceChip>
          ) : null}
          <ChoiceChip selected={statusFilter === "PAID"} onClick={() => setStatusFilter("PAID")}>
            Paid ({data.summary.paid})
          </ChoiceChip>
        </div>
        <div className="relative w-full sm:w-56">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
          <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search runner, reg, bib..." className="pl-9" />
        </div>
      </div>

      <div className="max-h-[50vh] overflow-auto rounded-xl border border-charcoal-200">
        <table className="min-w-full divide-y divide-charcoal-200 text-xs">
          <thead className="sticky top-0 bg-surface-soft text-left font-semibold uppercase tracking-wide text-charcoal-600">
            <tr>
              <th className="px-3 py-2.5">Runner</th>
              <th className="px-3 py-2.5">Category</th>
              <th className="px-3 py-2.5">Status / Bib</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-charcoal-100 bg-white">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-charcoal-500">
                  {data.summary.total === 0 ? "No runners added by this organisation yet." : "No runners match this filter."}
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.userId}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-charcoal-900">{r.fullName}</p>
                    <p className="text-charcoal-500">
                      {r.registrationNumber ? `${r.registrationNumber} · ` : ""}
                      {r.email}
                      {r.phone ? ` · ${r.phone}` : ""}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-charcoal-800">{r.distance || "Not selected yet"}</td>
                  <td className="px-3 py-2.5">
                    {r.entryStatus === "PAID" ? (
                      <Badge tone="success">{r.bibNumber ? `Paid · Bib ${r.bibNumber}` : "Paid"}</Badge>
                    ) : r.entryStatus === "PAYMENT_PENDING" ? (
                      <Badge tone="warning">Payment pending</Badge>
                    ) : (
                      <Badge tone="neutral">Not entered yet</Badge>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OrgRunnersModal({
  orgUserId,
  orgName,
  onClose,
}: {
  orgUserId: string | null;
  orgName: string;
  onClose: () => void;
}) {
  const [resolvedName, setResolvedName] = useState("");
  const handleClose = () => {
    setResolvedName("");
    onClose();
  };

  return (
    <Modal open={Boolean(orgUserId)} onClose={handleClose} title={`Runners — ${resolvedName || orgName}`}>
      {orgUserId ? <OrgRunnersBody key={orgUserId} orgUserId={orgUserId} onTitleChange={setResolvedName} /> : null}
    </Modal>
  );
}
