"use client";

import { useMemo, useState } from "react";
import { LuDownload } from "react-icons/lu";
import {
  adminMarkKitCollectedAction,
  adminUndoKitCollectedAction,
} from "@/app/actions/adminOps";
import type { ApiRunnerRegistration } from "@/lib/api";
import { Badge, Button, ChoiceChip, Notice } from "@/components/ui";
import { AdminTable, PersonCell, Toolbar, formatDateTime, matches, td, useAdminAction } from "@/components/admin/shared";
import { downloadRunnersWorkbook } from "@/components/admin/exports";
import { registeredToday } from "@/components/admin/sections/overview";
import { isPaid } from "@/lib/payments";

type KitFilter = "all" | "today" | "pending" | "collected" | "no-bib";

/**
 * Registrations (all), Today's Registrations (created today) and Check-ins (kit pickup focus).
 * Bib assignment lives solely in /admin/bibs to avoid duplicate admin actions.
 */
export function RegistrationsSection({
  slug,
  runners,
  total,
}: {
  slug: "registrations" | "todays-registrations" | "check-ins";
  runners: ApiRunnerRegistration[];
  /** All registrations in the database; `runners` holds the most recent ones (capped). */
  total: number;
}) {
  const { run, confirmRun, pending } = useAdminAction();
  const [search, setSearch] = useState("");
  const [raceFilter, setRaceFilter] = useState<string>("all");
  const [kitFilter, setKitFilter] = useState<KitFilter>(
    slug === "check-ins" ? "pending" : slug === "todays-registrations" ? "today" : "all",
  );

  const base = useMemo(() => (slug === "todays-registrations" ? registeredToday(runners) : runners), [slug, runners]);
  const todaySet = useMemo(() => new Set(registeredToday(base).map((r) => r.id)), [base]);
  const collected = base.filter((r) => r.kitCollectedAt).length;
  const unassigned = base.filter((r) => isPaid(r.paymentStatus) && !r.bibNumber).length;
  const raceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of base) if (r.distance) set.add(r.distance);
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [base]);

  const rows = useMemo(
    () =>
      base.filter((r) => {
        if (raceFilter !== "all" && r.distance !== raceFilter) return false;
        if (kitFilter === "today" && !todaySet.has(r.id)) return false;
        if (kitFilter === "pending" && r.kitCollectedAt) return false;
        if (kitFilter === "collected" && !r.kitCollectedAt) return false;
        if (kitFilter === "no-bib" && !(isPaid(r.paymentStatus) && !r.bibNumber)) return false;
        return matches(search, r.fullName, r.registrationNumber, r.bibNumber, r.email, r.phone, r.distance);
      }),
    [base, raceFilter, todaySet, kitFilter, search],
  );

  return (
    <div className="space-y-4">
      {total > runners.length ? (
        <Notice tone="warning">
          Showing the latest {runners.length} of {total} registrations. Older registrations are not in this list, its counts or its export yet.
        </Notice>
      ) : null}
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge tone="neutral">{base.length} registrations</Badge>
        <Badge tone={unassigned ? "warning" : "success"}>{unassigned} paid, no bib yet</Badge>
        <Badge tone="success">{collected} kits collected</Badge>
        <Badge tone={base.length - collected ? "warning" : "success"}>{base.length - collected} kits pending</Badge>
      </div>

      <Toolbar search={search} onSearch={setSearch} placeholder="Search name, registration no., bib, phone...">
        <Button type="button" size="sm" variant="secondary" icon={LuDownload} onClick={() => downloadRunnersWorkbook(rows, "rajgir_marathon_registrations.xlsx")}>
          Export shown (.xlsx)
        </Button>
      </Toolbar>

      <div className="flex flex-col gap-2.5 rounded-card border border-charcoal-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter registrations by status">
          <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Status</span>
          {(
            [
              ["all", "All"],
              ...(slug !== "todays-registrations" ? ([["today", "Registered today"]] as const) : []),
              ["no-bib", "Paid, no bib yet"],
              ["pending", "Kit pending"],
              ["collected", "Kit collected"],
            ] as const
          ).map(([value, label]) => (
            <ChoiceChip key={value} selected={kitFilter === value} onClick={() => setKitFilter(value)}>
              {label}
            </ChoiceChip>
          ))}
        </div>

        {raceOptions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-charcoal-100 pt-2.5" role="group" aria-label="Filter registrations by race category">
            <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Race</span>
            <ChoiceChip selected={raceFilter === "all"} onClick={() => setRaceFilter("all")}>
              All races
            </ChoiceChip>
            {raceOptions.map((dist) => (
              <ChoiceChip key={dist} selected={raceFilter === dist} onClick={() => setRaceFilter(dist)}>
                {dist}
              </ChoiceChip>
            ))}
          </div>
        ) : null}
      </div>

      <AdminTable
        columns={["Reg. no.", "Runner", "Category", "Bib", "Kit", "Registered", "Actions"]}
        isEmpty={rows.length === 0}
        empty={slug === "todays-registrations" && base.length === 0 ? "No registrations today yet." : "No registrations match."}
        caption="Registrations"
      >
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={`${td} font-mono text-xs font-bold`}>{r.registrationNumber}</td>
            <td className={td}>
              <PersonCell name={r.fullName ?? ""} src={r.avatarUrl}>
                <p className="font-semibold text-charcoal-900">{r.fullName}</p>
                <p className="text-xs text-charcoal-500">
                  {r.email} | {r.phone || "-"}
                </p>
              </PersonCell>
            </td>
            <td className={`${td} text-xs`}>
              {r.distance}
              <br />
              <span className="text-charcoal-500">T-shirt {r.tshirtSize}</span>
            </td>
            <td className={td}>{r.bibNumber ? <Badge tone="success">#{r.bibNumber}</Badge> : <Badge tone="warning">Unassigned</Badge>}</td>
            <td className={td}>
              {r.kitCollectedAt ? (
                <Badge tone="success">Collected{r.kitCollectedBy && r.kitCollectedBy !== "SELF" ? ` by ${r.kitCollectedBy}` : ""}</Badge>
              ) : (
                <Badge tone="neutral">Pending</Badge>
              )}
            </td>
            <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(r.createdAt)}</td>
            <td className={td}>
              <div className="flex flex-wrap gap-2">
                {!r.kitCollectedAt ? (
                  <Button type="button" size="sm" variant="primary" disabled={pending} onClick={() => run(() => adminMarkKitCollectedAction(r.registrationNumber, "SELF"), `Kit marked collected for ${r.fullName}.`)}>
                    Kit collected
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => confirmRun(`Undo the kit pickup for ${r.fullName}?`, () => adminUndoKitCollectedAction(r.registrationNumber), `Kit pickup undone for ${r.fullName}.`)}
                  >
                    Undo pickup
                  </Button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
