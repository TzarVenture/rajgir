"use client";

import { useState } from "react";
import { updateMyInfluencerProfile } from "@/app/actions/influencer";
import { AboutFields, OfferField } from "@/components/influencer/ProfileFields";
import { useRun } from "@/components/influencer/useRun";
import { Button, Notice } from "@/components/ui";
import type { ApiInfluencerProfileInput } from "@/lib/api";

export function ProfileEditor({ initial }: { initial: ApiInfluencerProfileInput }) {
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useRun();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    run(() => updateMyInfluencerProfile(draft), () => setSaved(true));
  }

  function change(value: ApiInfluencerProfileInput) {
    setSaved(false);
    setDraft(value);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <AboutFields id="me" value={draft} onChange={change} />
      <OfferField id="me" value={draft} onChange={change} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {saved ? <Notice tone="success">Your profile is saved.</Notice> : null}
      <Button type="submit" size="md" loading={pending}>
        Save profile
      </Button>
    </form>
  );
}
