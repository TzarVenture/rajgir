"use client";

import { useState } from "react";
import Link from "next/link";
import { adminUpdateIncidentAction } from "@/app/actions/adminOps";
import type { ApiIncident } from "@/lib/api";
import { Badge, Button, ChoiceChip, Field, Modal, Notice, Textarea } from "@/components/ui";
import { EmptyRow, FormActions, Panel, StatusBadge, formatDateTime, useAdminAction } from "@/components/admin/shared";
import { Avatar } from "@/components/profile/Avatar";
import { AutoRefresh } from "@/components/volunteerOps/AutoRefresh";

type AdminIncident = ApiIncident & {
  volunteer?: { id?: string; fullName?: string; phone?: string | null; assignedStation?: string | null; avatarUrl?: string | null } | null;
};

/**
 * Live race control: incidents and SOS alerts, unresolved SOS first (order comes from the API). The page refreshes
 * itself so new alerts appear without a reload; a decision made on a stale screen is refused, and the reporter is
 * told when their report is acknowledged or resolved.
 */
export function LiveRaceSection({ incidents }: { incidents: AdminIncident[] }) {
  const { run, pending } = useAdminAction();
  const [showResolved, setShowResolved] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<AdminIncident | null>(null);
  const [note, setNote] = useState("");

  const open = incidents.filter((i) => i.status !== "RESOLVED");
  const shown = showResolved ? incidents : open;
  const openSos = open.filter((i) => i.isSos).length;

  return (
    <div className="space-y-4">
      {openSos ? (
        <Notice tone="error" title={`${openSos} SOS alert${openSos === 1 ? "" : "s"} not resolved`}>
          SOS alerts are listed first. Call the reporter and send help, then acknowledge so they know race control has it.
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <AutoRefresh seconds={20} paused={Boolean(resolveTarget) || pending} />
        <Badge tone={openSos ? "error" : "success"}>{openSos} open SOS</Badge>
        <Badge tone={open.length ? "warning" : "success"}>{open.length} open incidents</Badge>
        <ChoiceChip selected={showResolved} onClick={() => setShowResolved((v) => !v)}>
          {showResolved ? "Hide resolved" : "Show resolved too"}
        </ChoiceChip>
      </div>

      <Panel title={`Incidents and SOS alerts (${shown.length})`}>
        {shown.length === 0 ? (
          <EmptyRow>{showResolved ? "No incidents reported." : "No open incidents."}</EmptyRow>
        ) : (
          <ul className="divide-y divide-charcoal-100">
            {shown.map((inc) => (
              <li key={inc.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {inc.isSos ? <Badge tone="error">SOS</Badge> : null}
                    <StatusBadge status={inc.status} />
                    <Badge tone={inc.severity === "CRITICAL" || inc.severity === "HIGH" ? "error" : "neutral"}>{inc.severity}</Badge>
                    <span className="font-bold text-charcoal-900">{inc.type.replace(/_/g, " ")}</span>
                  </div>
                  <p className="mt-1 break-words text-sm text-charcoal-700">{inc.description}</p>
                  <p className="mt-1 text-xs text-charcoal-500">
                    {inc.location}
                    {inc.runnerBib ? ` | Runner bib ${inc.runnerBib}` : ""} | {formatDateTime(inc.createdAt)}
                  </p>
                  {inc.volunteer?.fullName ? (
                    <p className="mt-2 flex items-center gap-2 text-xs text-charcoal-600">
                      <Avatar name={inc.volunteer.fullName} src={inc.volunteer.avatarUrl} size="xs" />
                      <span>
                        Reported by{" "}
                        {inc.volunteer.id ? (
                          <Link href={`/admin/volunteers/${inc.volunteer.id}`} className="font-semibold hover:text-brand-red">
                            {inc.volunteer.fullName}
                          </Link>
                        ) : (
                          inc.volunteer.fullName
                        )}
                        {inc.volunteer.phone ? (
                          <>
                            {" "}
                            (<a href={`tel:${inc.volunteer.phone}`} className="text-brand-red hover:underline">{inc.volunteer.phone}</a>)
                          </>
                        ) : null}
                      </span>
                    </p>
                  ) : null}
                  {inc.resolutionNote ? <p className="mt-1 text-xs italic text-charcoal-600">Resolution: {inc.resolutionNote}</p> : null}
                  {inc.handledBy ? <p className="mt-1 text-xs text-charcoal-500">Handled by {inc.handledBy}</p> : null}
                </div>
                {inc.status !== "RESOLVED" ? (
                  <div className="flex shrink-0 gap-2">
                    {inc.status === "OPEN" ? (
                      <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => adminUpdateIncidentAction(inc.id, "ACKNOWLEDGED", undefined, inc.updatedAt), "Incident acknowledged. The reporter has been told.")}>
                        Acknowledge
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={pending}
                      onClick={() => {
                        setResolveTarget(inc);
                        setNote("");
                      }}
                    >
                      Resolve
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => run(() => adminUpdateIncidentAction(inc.id, "OPEN", undefined, inc.updatedAt), "Incident re-opened.")}
                  >
                    Re-open
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal open={Boolean(resolveTarget)} onClose={() => setResolveTarget(null)} title="Resolve incident">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resolveTarget) return;
            run(() => adminUpdateIncidentAction(resolveTarget.id, "RESOLVED", note.trim() || undefined, resolveTarget.updatedAt), "Incident resolved. The reporter has been told.", () => setResolveTarget(null));
          }}
          className="space-y-4"
        >
          <Field htmlFor="adm-resolution" label="What was done (optional)" hint="Kept with the incident for the race report.">
            <Textarea id="adm-resolution" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
          <FormActions onCancel={() => setResolveTarget(null)} submitLabel="Mark resolved" pending={pending} />
        </form>
      </Modal>
    </div>
  );
}
