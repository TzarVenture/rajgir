"use client";

import type { ApiSocialPlatform } from "@/lib/api";
import { SOCIAL_PLATFORMS, audienceWord, followersOptional, platformPlaceholder, type SocialDraft } from "@/lib/influencers";
import { Field, Select, TextInput } from "@/components/ui";

/** Platform, link and numbers of one social account. */
export function SocialAccountFields({
  id,
  value,
  onChange,
  youtubeAuto,
  staff = false,
}: {
  id: string;
  value: SocialDraft;
  onChange: (value: SocialDraft) => void;
  /** YouTube numbers are fetched by us. */
  youtubeAuto: boolean;
  staff?: boolean;
}) {
  const auto = value.platform === "YOUTUBE" && youtubeAuto;
  const word = audienceWord(value.platform);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Platform" htmlFor={`${id}-platform`} required>
        <Select id={`${id}-platform`} value={value.platform} onChange={(e) => onChange({ ...value, platform: e.target.value as ApiSocialPlatform })}>
          {SOCIAL_PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Link or username" htmlFor={`${id}-profile`} required>
        <TextInput
          id={`${id}-profile`}
          required
          maxLength={500}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={value.profile}
          onChange={(e) => onChange({ ...value, profile: e.target.value })}
          placeholder={platformPlaceholder(value.platform)}
        />
      </Field>
      <Field
        label={`Number of ${word}`}
        htmlFor={`${id}-followers`}
        required={!followersOptional(value.platform, { youtubeAuto, staff })}
        hint={auto ? "We read this from YouTube, so you can leave it empty." : "A whole number, for example 45000"}
      >
        <TextInput
          id={`${id}-followers`}
          inputMode="numeric"
          maxLength={16}
          value={value.followers}
          onChange={(e) => onChange({ ...value, followers: e.target.value })}
        />
      </Field>
      <Field label="Average reach per post" htmlFor={`${id}-reach`} hint="Optional. People who see a typical post">
        <TextInput
          id={`${id}-reach`}
          inputMode="numeric"
          maxLength={16}
          value={value.avgReach}
          onChange={(e) => onChange({ ...value, avgReach: e.target.value })}
        />
      </Field>
    </div>
  );
}
