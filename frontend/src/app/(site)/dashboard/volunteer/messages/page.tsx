import React from "react";
import { redirect } from "next/navigation";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { VolunteerSubpageHeader } from "@/components/dashboard/volunteer/VolunteerSubpageHeader";
import { VolunteerThread } from "@/components/volunteerOps/VolunteerThread";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { EVENT } from "@/lib/event";
import { getVolunteerDashboardContext } from "@/lib/volunteerDashboard";

export const metadata = {
  title: "Messages | Volunteer Dashboard",
};

/** The volunteer's thread with the volunteer desk: questions both ways, announcements and a record of every change. */
export default async function VolunteerMessagesPage() {
  const { load, data } = await getVolunteerDashboardContext("/dashboard/volunteer/messages");
  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Volunteer" registerHref="/register/volunteer" />;
  if (load.kind !== "ok" || !data) {
    return (
      <Notice tone="error" title="We could not load your messages">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  // Opening the thread marks it read.
  const thread = await api.volunteers.messages(ctx);

  return (
    <div className="space-y-6">
      <VolunteerSubpageHeader
        title="Messages"
        description="Talk to the volunteer desk: shift swaps, questions, anything about your duty. Announcements for your station or race arrive here too."
        role={data.role}
        station={data.v.assignedStation}
        sector={data.v.assignedSector}
        sectorColor={data.color}
        duty={data.duty}
        approved={data.approved}
        activeHref="/dashboard/volunteer/messages"
      />
      <SectionCard title="Volunteer desk" description="Every shift change, check-in correction and decision about your application is also recorded here.">
        {thread.success && thread.data ? (
          <VolunteerThread messages={thread.data.messages} viewer="volunteer" />
        ) : (
          <Notice tone="error" title="Messages could not be loaded">
            {thread.error ?? "Please refresh the page in a moment."}
          </Notice>
        )}
      </SectionCard>
    </div>
  );
}
