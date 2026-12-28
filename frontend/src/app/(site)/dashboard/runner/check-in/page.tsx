import { redirect } from "next/navigation";
import { RaceDayCheckIn } from "@/components/dashboard/runner/RaceDayCheckIn";
import { PageHeader, PortalLinkButton, PortalNotice, StatePanel } from "@/components/portal/primitives";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT, formatDate } from "@/lib/event";

export const metadata = {
  title: "Race-day Check-in | Rajgir Marathon 2027",
};

/** Where each of the runner's races starts, with Google Maps directions, and the GPS arrival check-in on race day. */
export default async function RunnerCheckInPage() {
  const user = await requireUser("/dashboard/runner/check-in");
  if (user.role !== "RUNNER") redirect("/dashboard");
  const ctx = await authContext();
  if (!ctx) redirect("/login?redirect=/dashboard/runner/check-in");
  const res = await api.raceDay.mine(ctx);

  if (!res.success || !res.data) {
    return (
      <PortalNotice tone="err" title="We could not load your race day">
        {res.error ?? "Please refresh the page in a moment."} If this keeps happening, contact {EVENT.contacts.helpEmail}.
      </PortalNotice>
    );
  }

  if (res.data.races.length === 0) {
    return (
      <StatePanel
        icon="pin"
        title="No paid race entry yet"
        action={
          <PortalLinkButton href="/dashboard/runner/race" variant="primary">
            Go to My Races
          </PortalLinkButton>
        }
      >
        Race-day directions and check-in appear here once your race entry is paid.
      </StatePanel>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Race-day Check-in"
        subtitle={`Get directions to your start venue, and check in when you arrive on ${formatDate(res.data.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`}
      />
      <RaceDayCheckIn races={res.data.races} />
    </div>
  );
}
