"use client";

import Link from "next/link";
import { LuRotateCcw } from "react-icons/lu";
import { applyAgainAsInfluencer } from "@/app/actions/influencer";
import { useRun } from "@/components/influencer/useRun";
import { Button, Notice } from "@/components/ui";
import type { ApiInfluencerStatus } from "@/lib/api";
import { EVENT } from "@/lib/event";

/** What the organisers decided and what the influencer can do now. */
export function ApplicationStatus({ status, reason }: { status: ApiInfluencerStatus; reason: string | null }) {
  const { pending, error, run } = useRun();

  if (status === "approved") {
    return (
      <Notice tone="success" title="Your application is approved">
        You can post in the feed and ask for referral links.
      </Notice>
    );
  }
  if (status === "pending") {
    return (
      <Notice tone="info" title="Your application is under review">
        The organisers are looking at your profiles. You can still edit your details. Posting and referral links open after approval.
      </Notice>
    );
  }
  if (status === "rejected") {
    return (
      <Notice tone="error" title="Your application was not approved">
        {reason ? <p>Reason: {reason}</p> : null}
        <p className="mt-1">
          Update your{" "}
          <Link href="/dashboard/influencer/profile" className="font-semibold underline">
            profile and social accounts
          </Link>
          , then apply again.
        </p>
        {error ? <p className="mt-2 font-semibold">{error}</p> : null}
        <Button size="sm" icon={LuRotateCcw} loading={pending} className="mt-3" onClick={() => run(applyAgainAsInfluencer)}>
          Apply again
        </Button>
      </Notice>
    );
  }
  return (
    <Notice tone="error" title={status === "suspended" ? "Your influencer profile is suspended" : "Your influencer profile is not active"}>
      {reason ? <p>Reason: {reason}</p> : null}
      <p>Posting and referral links are off. For help, write to {EVENT.contacts.helpEmail}.</p>
    </Notice>
  );
}
