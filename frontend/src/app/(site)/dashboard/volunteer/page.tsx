import React from "react";
import Link from "next/link";
import { LuAward, LuCircleCheck, LuClock, LuMapPin, LuUserCheck } from "react-icons/lu";
import { getVolunteerDashboardContext, DUTY_LABELS } from "@/lib/volunteerDashboard";
import { ActionItems, RegistrationMissing } from "@/components/dashboard/ActionItems";
import { VolunteerReappealButton } from "@/components/dashboard/VolunteerReappealButton";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { QuickCheckInBar } from "@/components/dashboard/volunteer/QuickCheckInBar";
import {
  MiniDonutChart,
  ProgressBarCard,
  QuickActionsCard,
} from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, Notice, StatCard } from "@/components/ui";
import { EVENT, formatDate, formatDateTime, formatTime } from "@/lib/event";

export const metadata = {
  title: "Volunteer Dashboard | Rajgir Marathon 2027",
};

export default async function VolunteerDashboard() {
  const { load, data } = await getVolunteerDashboardContext("/dashboard/volunteer");

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Volunteer" registerHref="/register/volunteer" />;
  if (load.kind !== "ok" || !data) {
    return (
      <Notice tone="error" title="We could not load your volunteer dashboard">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }

  const {
    v,
    incidents,
    approved,
    rejected,
    role,
    volunteerId,
    shiftLabel,
    completed,
    hoursServed,
    activeAttendance,
    checklistDone,
    totalChecklistItems,
    todo,
    duty,
  } = data;

  const remainingChecklist = Math.max(0, totalChecklistItems - checklistDone);

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            {approved ? (
              <Badge tone="success">
                <LuCircleCheck className="h-3 w-3" aria-hidden /> Approved Volunteer
              </Badge>
            ) : rejected ? (
              <Badge tone="error">Not Accepted</Badge>
            ) : (
              <Badge tone="warning">Application Under Review</Badge>
            )}
            <Badge tone="brand">{role}</Badge>
          </>
        }
        title={`Welcome, ${v.fullName}`}
        subtitle={`ID: ${volunteerId} • Race Day: ${formatDate(EVENT.raceDate, { weekday: "short", year: undefined })} • Briefing: ${formatDateTime(EVENT.volunteerBriefing.at)}`}
      />

      {approved ? (
        <QuickCheckInBar
          dutyStatus={duty}
          checkInOpen={data.checkInOpen}
          checkedInAt={activeAttendance?.checkInAt ?? null}
          stationName={v.assignedStation}
          shiftLabel={shiftLabel}
          activeShiftEndsAt={v.shiftEnd ?? null}
        />
      ) : null}

      {rejected ? (
        <Notice tone="error" title="Your volunteer application was not accepted">
          <p className="text-sm text-red-900">
            Volunteer check-in, attendance, and station assignment tools are disabled. You can submit a re-appeal below to request another review from the organizers.
          </p>
          <VolunteerReappealButton className="mt-3" rejectionNote={data.v.rejectionNote} />
        </Notice>
      ) : null}

      {data.shiftsToConfirm ? (
        <Notice tone="warning" title={`${data.shiftsToConfirm} shift${data.shiftsToConfirm === 1 ? "" : "s"} waiting for your answer`}>
          The volunteer desk sent you {data.shiftsToConfirm === 1 ? "a shift" : "shifts"}.{" "}
          <Link href="/dashboard/volunteer/shift" className="font-semibold underline">
            Confirm or decline
          </Link>{" "}
          so they can plan your station.
        </Notice>
      ) : null}
      {data.unreadMessages ? (
        <Notice tone="info" title={`${data.unreadMessages} new message${data.unreadMessages === 1 ? "" : "s"} from the volunteer desk`}>
          <Link href="/dashboard/volunteer/messages" className="font-semibold underline">
            Open messages
          </Link>
        </Notice>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Duty Status"
          value={DUTY_LABELS[duty] ?? duty}
          icon={LuClock}
          hint={activeAttendance ? `Checked in at ${formatTime(activeAttendance.checkInAt)}` : shiftLabel ?? "Shift pending"}
        />
        <StatCard
          label="Assigned Station"
          value={v.assignedStation ?? "Unassigned"}
          icon={LuMapPin}
          hint={`Sector: ${v.assignedSector ?? "TBA"}`}
        />
        <StatCard
          label="Supervisor"
          value={v.supervisorName ?? "Volunteer Desk"}
          icon={LuUserCheck}
          hint={v.supervisorPhone ?? "Assigned before race week"}
        />
        <StatCard
          label="Hours Served"
          value={`${hoursServed.toFixed(1)}`}
          icon={LuAward}
          hint={`${completed.length} shift${completed.length === 1 ? "" : "s"} • ${incidents.length} incident${incidents.length === 1 ? "" : "s"}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProgressBarCard
          title="Station Checklist Progress"
          value={checklistDone}
          max={Math.max(1, totalChecklistItems)}
          color="#137a45"
          subtitle="Complete every pre-race verification item at your station"
        />

        <MiniDonutChart
          title="Checklist Breakdown"
          centerLabel="Tasks"
          emptyText="No checklist tasks assigned yet."
          data={[
            { label: "Completed", value: checklistDone, color: "#137a45" },
            { label: "Remaining", value: remainingChecklist, color: "#c78a12" },
          ]}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Duty & Shift Control", description: "Check in/out & view shift status", href: "/dashboard/volunteer/shift" },
          { label: "Station Checklist", description: `${checklistDone}/${totalChecklistItems} items complete`, href: "/dashboard/volunteer/checklist" },
          { label: "Accreditation Badge", description: "Open your crew QR pass", href: "/dashboard/volunteer/badge" },
          { label: "Incident Desk", description: "Report or track field alerts", href: "/dashboard/volunteer/incidents" },
        ]}
      />

      <SectionCard title="Volunteer Milestones & To-Do">
        <ActionItems items={todo} />
      </SectionCard>

      <SectionCard title="Assignment Details">
        <DetailList
          rows={[
            { label: "Volunteer ID", value: volunteerId },
            { label: "Assigned Role", value: role },
            { label: "Station", value: v.assignedStation ?? "Awaiting deployment" },
            { label: "Sector", value: v.assignedSector ?? "To be assigned" },
            { label: "Briefing Venue", value: EVENT.volunteerBriefing.venue },
          ]}
        />
      </SectionCard>
    </div>
  );
}
