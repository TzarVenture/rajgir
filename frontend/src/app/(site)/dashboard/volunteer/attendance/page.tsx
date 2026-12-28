import type { Metadata } from "next";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { VolunteerAttendanceView } from "@/components/dashboard/volunteer/VolunteerAttendanceView";
import { VolunteerCertificateButton } from "@/components/dashboard/volunteer/VolunteerCertificateButton";
import { VolunteerSubpageHeader } from "@/components/dashboard/volunteer/VolunteerSubpageHeader";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { EVENT } from "@/lib/event";
import { getVolunteerDashboardContext } from "@/lib/volunteerDashboard";

export const metadata: Metadata = {
  title: "My Attendance | Volunteer Dashboard",
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function VolunteerAttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { load, data } = await getVolunteerDashboardContext("/dashboard/volunteer/attendance");

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Volunteer" registerHref="/register/volunteer" />;
  if (load.kind !== "ok" || !data) {
    return (
      <Notice tone="error" title="We could not load your attendance">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }

  const { v, approved, role, color, duty } = data;
  const month = /^\d{4}-\d{2}$/.test(one(sp.month)) ? one(sp.month) : undefined;
  const ctx = await authContext();
  const res = ctx && approved ? await api.volunteers.myAttendance(month, ctx) : null;

  return (
    <div className="space-y-6">
      <VolunteerSubpageHeader
        title="My Attendance"
        description="Every shift with your check-in and check-out times. Missed a check-in or forgot to check out? Choose the day and send a correction."
        role={role}
        station={v.assignedStation}
        sector={v.assignedSector}
        sectorColor={color}
        duty={duty}
        approved={approved}
        activeHref="/dashboard/volunteer/attendance"
      />
      {!approved ? (
        <Notice tone="info" title="Attendance starts after approval">
          Once the volunteer desk approves you and gives you shifts, your attendance appears here.
        </Notice>
      ) : res?.success && res.data ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <VolunteerCertificateButton
              volunteerName={v.fullName}
              volunteerId={data.volunteerId}
              role={role}
              station={v.assignedStation}
              totalHours={res.data.totalHours}
              shiftsAttended={res.data.summary.present}
            />
          </div>
          <VolunteerAttendanceView data={res.data} />
        </div>
      ) : (
        <Notice tone="error" title="We could not load your attendance">
          {res?.error ?? "Please refresh the page in a moment."}
        </Notice>
      )}
    </div>
  );
}
