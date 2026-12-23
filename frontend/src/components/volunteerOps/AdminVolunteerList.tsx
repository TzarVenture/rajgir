"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuCalendarPlus, LuCheck, LuMessageSquare, LuSearch } from "react-icons/lu";
import { bulkVolunteerShiftsAction, staffVolunteerDecisionAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Checkbox, Modal, Notice, Select, TextInput } from "@/components/ui";
import type { ApiAdminVolunteerList, ApiRaceOption } from "@/lib/api";
import { SHIFT_STATUS, VOLUNTEER_STATUS, raceOf, shiftWhen } from "./labels";
import { ShiftForm, type StationOption } from "./ShiftForm";

const VIEWS: { key: string; label: string; count: (c: Record<string, number>) => number | undefined }[] = [
  { key: "", label: "All", count: () => undefined },
  { key: "status:pending", label: "Waiting for review", count: (c) => c.pending },
  { key: "status:approved", label: "Approved", count: (c) => c.approved },
  { key: "view:unassigned", label: "Approved, no shift", count: (c) => c.unassigned },
  { key: "view:unconfirmed", label: "Shift not confirmed", count: (c) => c.unconfirmed },
  { key: "view:on_duty", label: "On duty now", count: (c) => c.onDuty },
  { key: "status:rejected", label: "Rejected", count: (c) => c.rejected },
  { key: "status:withdrawn", label: "Withdrawn", count: (c) => c.withdrawn },
];

/**
 * Every volunteer, searched and filtered on the server (no 200-row cap): by status, by station or race of their
 * shifts, unassigned, unconfirmed or on duty. Select several to send them the same shift in one go.
 */
export function AdminVolunteerList({
  data,
  stations,
  races,
}: {
  data: ApiAdminVolunteerList;
  stations: StationOption[];
  races: ApiRaceOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);

  const current = params.get("status") ? `status:${params.get("status")}` : params.get("view") ? `view:${params.get("view")}` : "";
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("offset" in changes)) next.delete("offset");
    setSelected([]);
    router.push(`${pathname}${next.size ? `?${next}` : ""}`);
  };
  const pickView = (key: string) => {
    const [kind, value] = key.split(":");
    go({ status: kind === "status" ? value : null, view: kind === "view" ? value : null });
  };

  const approvable = data.volunteers.filter((v) => v.status === "approved").map((v) => v.id);
  const allPicked = approvable.length > 0 && approvable.every((id) => selected.includes(id));
  const page = Math.floor(data.offset / data.limit) + 1;
  const pages = Math.max(1, Math.ceil(data.total / data.limit));

  async function approve(id: string, version: string | undefined, name: string) {
    setBusy(id);
    const res = await staffVolunteerDecisionAction(id, "approve", undefined, version);
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: `${name} approved and told.` } : { tone: "error", text: res.error ?? "Could not approve." });
    if (res.success) router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Volunteer lists">
        {VIEWS.map((view) => {
          const n = view.count(data.counts);
          return (
            <button
              key={view.key}
              type="button"
              role="tab"
              aria-selected={current === view.key}
              onClick={() => pickView(view.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${current === view.key ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-brand-red"}`}
            >
              {view.label}
              {n !== undefined ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      <form
        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: q.trim() || null });
        }}
      >
        <label htmlFor="vol-search" className="sr-only">
          Search volunteers
        </label>
        <TextInput id="vol-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, phone, role or station" />
        <label htmlFor="vol-station" className="sr-only">
          Station
        </label>
        <Select id="vol-station" value={params.get("stationId") ?? ""} onChange={(e) => go({ stationId: e.target.value || null })}>
          <option value="">Any station</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <label htmlFor="vol-race" className="sr-only">
          Race
        </label>
        <Select id="vol-race" value={params.get("raceCategoryId") ?? ""} onChange={(e) => go({ raceCategoryId: e.target.value || null })}>
          <option value="">Any race</option>
          {races.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title}
            </option>
          ))}
        </Select>
        <Button type="submit" icon={LuSearch}>
          Search
        </Button>
      </form>

      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Done" : flash.tone === "warning" ? "Partly done" : "Not done"}>
          {flash.text}
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-charcoal-600">
          {data.total} volunteer{data.total === 1 ? "" : "s"}
          {data.total > data.count ? ` · showing ${data.offset + 1}-${data.offset + data.count}` : ""}
        </p>
        <Button type="button" size="sm" icon={LuCalendarPlus} disabled={!selected.length} onClick={() => setBulkOpen(true)}>
          Give {selected.length || ""} selected a shift
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-charcoal-200 bg-white">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Volunteers</caption>
          <thead className="bg-surface-soft text-left text-xs uppercase tracking-wide text-charcoal-600">
            <tr>
              <th className="p-3">
                <Checkbox
                  checked={allPicked}
                  disabled={!approvable.length}
                  onChange={(e) => setSelected(e.target.checked ? approvable : [])}
                  aria-label="Select every approved volunteer on this page"
                >
                  <span className="sr-only">Select all approved</span>
                </Checkbox>
              </th>
              <th className="p-3">Volunteer</th>
              <th className="p-3">Status</th>
              <th className="p-3">Next shift</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-charcoal-100">
            {data.volunteers.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-charcoal-500">
                  No volunteers match.
                </td>
              </tr>
            ) : null}
            {data.volunteers.map((v) => {
              const status = v.status ?? "pending";
              return (
                <tr key={v.id}>
                  <td className="p-3 align-top">
                    <Checkbox
                      checked={selected.includes(v.id)}
                      disabled={status !== "approved"}
                      onChange={(e) => setSelected((cur) => (e.target.checked ? [...cur, v.id] : cur.filter((x) => x !== v.id)))}
                      aria-label={`Select ${v.fullName}`}
                    >
                      <span className="sr-only">Select {v.fullName}</span>
                    </Checkbox>
                  </td>
                  <td className="p-3 align-top">
                    <Link href={`/admin/volunteers/${v.id}`} className="font-semibold text-charcoal-900 hover:text-brand-red">
                      {v.fullName}
                    </Link>
                    <p className="text-xs text-charcoal-500">
                      {v.email} · {v.phone || "-"} · prefers {v.rolePreference}
                    </p>
                  </td>
                  <td className="p-3 align-top">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={VOLUNTEER_STATUS[status]?.tone ?? "neutral"}>{VOLUNTEER_STATUS[status]?.label ?? status}</Badge>
                      {v.dutyStatus !== "OFF_DUTY" ? <Badge tone="success">{v.dutyStatus === "ON_BREAK" ? "On break" : "On duty"}</Badge> : null}
                      {(v.reappealCount ?? 0) > 0 && status === "pending" ? <Badge tone="info">Re-appeal</Badge> : null}
                      {v.unreadMessages ? (
                        <Badge tone="brand">
                          <LuMessageSquare aria-hidden /> {v.unreadMessages} new
                        </Badge>
                      ) : null}
                    </div>
                  </td>
                  <td className="p-3 align-top text-xs">
                    {v.nextShift ? (
                      <>
                        <span className="font-semibold text-charcoal-900">{v.nextShift.station.name}</span> · {raceOf(v.nextShift)}
                        <br />
                        {shiftWhen(v.nextShift)} <Badge tone={SHIFT_STATUS[v.nextShift.status].tone}>{SHIFT_STATUS[v.nextShift.status].label}</Badge>
                        {v.upcomingShifts > 1 ? <span className="block text-charcoal-500">+{v.upcomingShifts - 1} more</span> : null}
                      </>
                    ) : (
                      <span className="text-charcoal-500">{status === "approved" ? "No shift yet" : "—"}</span>
                    )}
                  </td>
                  <td className="p-3 align-top">
                    <div className="flex flex-wrap gap-2">
                      {status === "pending" ? (
                        <Button type="button" size="sm" icon={LuCheck} loading={busy === v.id} disabled={Boolean(busy)} onClick={() => approve(v.id, v.updatedAt, v.fullName)}>
                          Approve
                        </Button>
                      ) : null}
                      <Link
                        href={`/admin/volunteers/${v.id}`}
                        className="inline-flex items-center rounded-btn border border-charcoal-200 px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:border-brand-red"
                      >
                        Open
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <nav className="flex items-center justify-between text-sm" aria-label="Pages">
          <Button type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => go({ offset: String(Math.max(0, data.offset - data.limit)) })}>
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button type="button" size="sm" variant="secondary" disabled={page >= pages} onClick={() => go({ offset: String(data.offset + data.limit) })}>
            Next
          </Button>
        </nav>
      ) : null}

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title={`Same shift for ${selected.length} volunteer(s)`} size="lg">
        <ShiftForm
          stations={stations}
          races={races}
          submitLabel="Send shifts"
          onCancel={() => setBulkOpen(false)}
          onSubmit={async (payload) => {
            const res = await bulkVolunteerShiftsAction(selected, payload);
            if (!res.success || !res.data) return res;
            const { placed, failed, results } = res.data;
            const names = new Map(data.volunteers.map((v) => [v.id, v.fullName]));
            const why = results
              .filter((r) => !r.ok)
              .map((r) => `${names.get(r.volunteerId) ?? "One volunteer"}: ${r.error}`)
              .join(" ");
            setFlash({ tone: failed ? (placed ? "warning" : "error") : "success", text: `${placed} placed and asked to confirm.${failed ? ` ${failed} not placed. ${why}` : ""}` });
            setBulkOpen(false);
            setSelected([]);
            router.refresh();
            return { success: true };
          }}
        />
      </Modal>
    </div>
  );
}
