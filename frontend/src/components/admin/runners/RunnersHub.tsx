"use client";

import { useState } from "react";
import { LuCheck, LuTrash2, LuX } from "react-icons/lu";
import { adminDeleteRunnerAppealAction, adminReviewRunnerAppealAction } from "@/app/actions/adminOps";
import type { ApiAdminRunnerAppeal, ApiRunnerRegistration } from "@/lib/api";
import { Button, ChoiceChip } from "@/components/ui";
import { AdminTable, StatusBadge, Toolbar, formatDateTime, matches, td, useAdminAction } from "@/components/admin/shared";
import { RegistrationsSection } from "@/components/admin/sections/registrations";

type RunnersTab = "registrations" | "appeals";
type AppealFilter = "waiting" | "all";

function RunnerLateAppealsPanel({ appeals }: { appeals: ApiAdminRunnerAppeal[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [filter, setFilter] = useState<AppealFilter>("waiting");
  const [search, setSearch] = useState("");

  const waitingCount = appeals.filter((a) => a.status === "PENDING").length;
  const shown = appeals.filter((a) => {
    if (filter === "waiting" && a.status !== "PENDING") return false;
    return matches(
      search,
      a.categoryDistance,
      a.categoryTitle,
      a.reason,
      a.fullName,
      a.email,
      a.phone ?? "",
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter late-entry appeals">
          <ChoiceChip selected={filter === "waiting"} onClick={() => setFilter("waiting")}>
            Waiting ({waitingCount})
          </ChoiceChip>
          <ChoiceChip selected={filter === "all"} onClick={() => setFilter("all")}>
            All ({appeals.length})
          </ChoiceChip>
        </div>
      </div>

      <Toolbar search={search} onSearch={setSearch} placeholder="Search runner, email, phone, race category, reason..." />

      <AdminTable
        caption="Runner late-entry appeals"
        columns={["Category & Reason", "Runner", "Submitted", "Status", "Actions"]}
        empty={filter === "waiting" ? "No late-entry appeals waiting for review." : "No late-entry appeals submitted yet."}
        isEmpty={shown.length === 0}
      >
        {shown.map((a) => {
          const isPending = a.status === "PENDING";
          return (
            <tr key={a.id} className="hover:bg-charcoal-50/70">
              <td className={td}>
                <p className="font-semibold text-charcoal-900">
                  {a.categoryDistance}
                  {a.categoryTitle ? ` — ${a.categoryTitle}` : ""}
                </p>
                {a.reason ? <p className="mt-0.5 text-xs text-charcoal-500">{a.reason}</p> : null}
              </td>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{a.fullName || "Runner"}</p>
                <p className="text-xs text-charcoal-500">
                  {[a.email, a.phone].filter(Boolean).join(" | ")}
                </p>
              </td>
              <td className={`${td} text-xs text-charcoal-600`}>
                {a.createdAt ? formatDateTime(a.createdAt) : "—"}
              </td>
              <td className={td}>
                <StatusBadge status={a.status} />
              </td>
              <td className={td}>
                {isPending ? (
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      icon={LuCheck}
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => adminReviewRunnerAppealAction(a.id, "approve"),
                          `Approved late entry for ${a.fullName || a.email} (${a.categoryDistance}).`,
                        )
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={LuX}
                      disabled={pending}
                      onClick={() =>
                        confirmRun(
                          `Reject late-entry appeal from ${a.fullName || a.email} for ${a.categoryDistance}?`,
                          () => adminReviewRunnerAppealAction(a.id, "reject"),
                          `Rejected late entry for ${a.fullName || a.email}.`,
                        )
                      }
                    >
                      Reject
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    icon={LuTrash2}
                    disabled={pending}
                    className="text-red-700 hover:bg-red-50 hover:text-red-800"
                    onClick={() =>
                      confirmRun(
                        `Delete this ${a.status.toLowerCase()} late-entry appeal from ${a.fullName || a.email} (${a.categoryDistance})? This permanently removes it from the database.`,
                        () => adminDeleteRunnerAppealAction(a.id),
                        `Deleted late-entry appeal from ${a.fullName || a.email}.`,
                      )
                    }
                  >
                    Delete
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </AdminTable>
    </div>
  );
}

/** Unified Admin Runners route (/admin/registrations): Registrations & Bibs + Late-Entry Appeals tabs. */
export function RunnersHub({
  runners,
  total,
  appeals,
}: {
  runners: ApiRunnerRegistration[];
  total: number;
  appeals: ApiAdminRunnerAppeal[];
}) {
  const [tab, setTab] = useState<RunnersTab>("registrations");
  const waitingCount = appeals.filter((a) => a.status === "PENDING").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Runner management sections">
        <ChoiceChip selected={tab === "registrations"} onClick={() => setTab("registrations")}>
          Registrations ({total})
        </ChoiceChip>
        <ChoiceChip selected={tab === "appeals"} onClick={() => setTab("appeals")}>
          Late-Entry Appeals ({waitingCount > 0 ? `${waitingCount} waiting` : appeals.length})
        </ChoiceChip>
      </div>

      {tab === "registrations" ? (
        <RegistrationsSection slug="registrations" runners={runners} total={total} />
      ) : (
        <RunnerLateAppealsPanel appeals={appeals} />
      )}
    </div>
  );
}
