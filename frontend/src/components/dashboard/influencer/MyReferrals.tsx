"use client";

import { useState } from "react";
import { createMyReferralLink, deleteMyReferralLink, requestReferralAccess, updateMyReferralLink } from "@/app/actions/influencer";
import { ReferralLinks, type ShareableLink } from "@/components/influencer/ReferralLinks";
import { useRun } from "@/components/influencer/useRun";
import { Button, Field, Notice, Textarea } from "@/components/ui";

/** Asks the organisers to switch referral links on. */
export function RequestReferralAccess({ again }: { again: boolean }) {
  const [note, setNote] = useState("");
  const { pending, error, run } = useRun();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => requestReferralAccess(note));
      }}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p className="text-sm text-charcoal-700">
        {again
          ? "The organisers switched your links off. You can ask for access again."
          : "Ask the organisers for access. They will talk to you first, then switch your links on."}
      </p>
      <Field label="Message to the organisers" htmlFor="ref-note" hint="Optional">
        <Textarea id="ref-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Where do you plan to share your links?" />
      </Field>
      <Button type="submit" size="md" loading={pending}>
        Request referral access
      </Button>
    </form>
  );
}

const actions = { create: createMyReferralLink, update: updateMyReferralLink, remove: deleteMyReferralLink };

export function MyReferralLinks(props: { links: ShareableLink[]; maxLinks: number; canEdit: boolean; blocked?: string }) {
  return <ReferralLinks {...props} actions={actions} />;
}
