import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { Notice } from "@/components/ui";
import { EVENT } from "@/lib/event";

/** Shown instead of a page when the influencer profile is missing or could not be loaded. */
export function InfluencerLoadProblem({ load }: { load: { kind: string; message?: string } }) {
  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Influencer / Content Creator" registerHref="/register/influencer" />;
  return (
    <Notice tone="error" title="We could not load your influencer profile">
      {load.message ?? "Please try again."} If this keeps happening, contact {EVENT.contacts.helpEmail}.
    </Notice>
  );
}
