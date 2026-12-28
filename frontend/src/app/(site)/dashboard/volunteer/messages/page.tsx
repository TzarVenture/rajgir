import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuPhone, LuShieldAlert, LuUserCheck } from "react-icons/lu";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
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
    <div className="space-y-4">
      <VolunteerSubpageHeader
        title="Messages"
        description="Talk to the volunteer desk about shift swaps, questions, or station updates."
        role={data.role}
        station={data.v.assignedStation}
        sector={data.v.assignedSector}
        sectorColor={data.color}
        duty={data.duty}
        approved={data.approved}
        activeHref="/dashboard/volunteer/messages"
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        {thread.success && thread.data ? (
          <VolunteerThread messages={thread.data.messages} viewer="volunteer" />
        ) : (
          <Notice tone="error" title="Messages could not be loaded">
            {thread.error ?? "Please refresh the page in a moment."}
          </Notice>
        )}

        <aside className="space-y-3 rounded-card border border-charcoal-200 bg-white p-4 text-sm">
          <h2 className="flex items-center gap-2 font-bold text-charcoal-900">
            <LuUserCheck className="h-4 w-4 text-brand-red" aria-hidden /> Volunteer desk
          </h2>
          <p className="text-xs leading-relaxed text-charcoal-600">
            Every shift change, attendance update, and application decision is automatically logged in this thread.
          </p>

          {data.v.supervisorName ? (
            <div className="rounded-btn border border-charcoal-200 bg-surface-soft p-3 text-xs">
              <p className="font-semibold text-charcoal-900">Supervisor: {data.v.supervisorName}</p>
              {data.v.supervisorPhone ? (
                <a href={`tel:${data.v.supervisorPhone}`} className="mt-1 inline-flex items-center gap-1.5 font-semibold text-brand-red hover:underline">
                  <LuPhone className="h-3.5 w-3.5" aria-hidden /> {data.v.supervisorPhone}
                </a>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-btn border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-900">
            <p className="flex items-center gap-1.5 font-semibold">
              <LuShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden /> Emergency on course?
            </p>
            <p className="mt-1">
              Do not wait for a message reply. Use{" "}
              <Link href="/dashboard/volunteer/incidents" className="font-semibold underline">
                SOS / Incidents
              </Link>{" "}
              or call 108 / 112.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
