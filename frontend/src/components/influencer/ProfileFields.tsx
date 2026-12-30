"use client";

import type { ApiInfluencerProfileInput } from "@/lib/api";
import { Field, TextInput, Textarea } from "@/components/ui";

interface Props {
  value: ApiInfluencerProfileInput;
  onChange: (value: ApiInfluencerProfileInput) => void;
  /** Prefix of the field ids (they must be unique on the page). */
  id: string;
}

/** Who the influencer is. */
export function AboutFields({ value, onChange, id }: Props) {
  const set = (key: keyof ApiInfluencerProfileInput) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Creator or channel name" htmlFor={`${id}-stage`}>
          <TextInput id={`${id}-stage`} maxLength={128} value={value.stageName} onChange={set("stageName")} placeholder="The name your audience knows" />
        </Field>
        <Field label="Content topic" htmlFor={`${id}-niche`} required>
          <TextInput id={`${id}-niche`} required maxLength={64} value={value.targetNiche} onChange={set("targetNiche")} placeholder="e.g. Running, fitness, Bihar travel" />
        </Field>
        <Field label="City" htmlFor={`${id}-city`}>
          <TextInput id={`${id}-city`} maxLength={64} value={value.city} onChange={set("city")} placeholder="Where you live" />
        </Field>
        <Field label="Country" htmlFor={`${id}-country`}>
          <TextInput id={`${id}-country`} maxLength={64} value={value.country} onChange={set("country")} />
        </Field>
      </div>
      <Field label="Languages you post in" htmlFor={`${id}-languages`}>
        <TextInput id={`${id}-languages`} maxLength={160} value={value.languages} onChange={set("languages")} placeholder="e.g. Hindi, English, Magahi" />
      </Field>
      <Field label="Short bio" htmlFor={`${id}-bio`} hint={`${value.bio.length} of 600 characters`}>
        <Textarea id={`${id}-bio`} rows={3} maxLength={600} value={value.bio} onChange={set("bio")} placeholder="Tell us about you and your audience" />
      </Field>
    </>
  );
}

/** What the influencer would do for the marathon. */
export function OfferField({ value, onChange, id }: Props) {
  return (
    <Field label="What can you create for the marathon?" htmlFor={`${id}-offer`} required>
      <Textarea
        id={`${id}-offer`}
        rows={4}
        required
        maxLength={2000}
        value={value.collaborationDeliverables}
        onChange={(e) => onChange({ ...value, collaborationDeliverables: e.target.value })}
        placeholder="e.g. 3 reels about registration, 1 race day video, stories from the finish line"
      />
    </Field>
  );
}
