"use client";

import { useRef, useState } from "react";
import { LuArrowRight, LuCircleCheck, LuMegaphone, LuPlus, LuShare2, LuTrash2, LuUserRound } from "react-icons/lu";
import { submitInfluencerRegistration } from "@/app/actions/registerPeople";
import { AboutFields, OfferField } from "@/components/influencer/ProfileFields";
import { SocialAccountFields } from "@/components/influencer/SocialAccountFields";
import { AccountSummary, Button, Card, FormSection, LinkButton, Notice } from "@/components/ui";
import type { ApiSocialAccountInput } from "@/lib/api";
import { postRegistrationPath } from "@/lib/auth/paths";
import type { AppUser } from "@/lib/auth/session";
import { EMPTY_PROFILE, MAX_SOCIAL_ACCOUNTS, emptySocial, socialInput, type SocialDraft } from "@/lib/influencers";

export default function InfluencerRegisterForm({ user, youtubeAuto }: { user: AppUser; youtubeAuto: boolean }) {
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [accounts, setAccounts] = useState<(SocialDraft & { key: number })[]>([{ ...emptySocial(), key: 0 }]);
  const [mainKey, setMainKey] = useState(0);
  const nextKey = useRef(1);
  const errorRef = useRef<HTMLDivElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ signedIn: boolean } | null>(null);

  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ block: "center" }));
  }

  function removeAccount(key: number) {
    const rest = accounts.filter((a) => a.key !== key);
    setAccounts(rest);
    if (mainKey === key) setMainKey(rest[0].key);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const socialAccounts: ApiSocialAccountInput[] = [];
    for (const account of accounts) {
      const input = socialInput(account, { youtubeAuto });
      if (input.ok === false) return fail(input.error);
      socialAccounts.push({ ...input.value, isPrimary: account.key === mainKey });
    }

    setSubmitting(true);
    try {
      // Name, email and mobile are not sent: the API uses the account.
      const result = await submitInfluencerRegistration({ ...profile, socialAccounts });
      if (!result.success) return fail(result.error ?? "We could not submit your application. Please try again.");
      setDone({ signedIn: result.signedIn ?? true });
      window.scrollTo({ top: 0 });
    } catch {
      fail("Could not reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Card className="text-center" padded={false}>
        <div className="p-6 sm:p-10">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
            <LuCircleCheck className="h-8 w-8" aria-hidden />
          </span>
          <h2 className="font-barlow text-[32px] font-bold uppercase leading-none text-charcoal-900">Application received</h2>
          <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-charcoal-600">
            Our team will open your profiles and review your application. You can see the result, and edit your details, in your dashboard.
          </p>
          <div className="mt-6 flex justify-center">
            <LinkButton href={postRegistrationPath("INFLUENCER", done.signedIn, user.email)} iconRight={LuArrowRight}>
              {done.signedIn ? "Go to my dashboard" : "Verify your email to continue"}
            </LinkButton>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div ref={errorRef} className="empty:hidden">
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>

      <AccountSummary name={user.name} email={user.email} phone={user.phone} title="Your account" />

      <FormSection icon={LuUserRound} title="1. About you" description="Tell us who you are and what you post about.">
        <AboutFields id="inf" value={profile} onChange={setProfile} />
      </FormSection>

      <FormSection icon={LuShare2} title="2. Your social accounts" description="Add every account you want to use for the marathon. We open each one to review your application.">
        {accounts.map((account, i) => (
          <fieldset key={account.key} className="rounded-card border border-charcoal-200 p-4">
            <legend className="px-1 text-sm font-semibold text-charcoal-800">Account {i + 1}</legend>
            <SocialAccountFields
              id={`inf-social-${account.key}`}
              value={account}
              youtubeAuto={youtubeAuto}
              onChange={(value) => setAccounts(accounts.map((a) => (a.key === account.key ? { ...value, key: a.key } : a)))}
            />
            {accounts.length > 1 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-charcoal-700">
                  <input type="radio" name="inf-main" className="h-4 w-4 accent-brand-red" checked={mainKey === account.key} onChange={() => setMainKey(account.key)} />
                  My main account
                </label>
                <Button variant="secondary" size="sm" icon={LuTrash2} onClick={() => removeAccount(account.key)}>
                  Remove
                </Button>
              </div>
            ) : null}
          </fieldset>
        ))}
        {accounts.length < MAX_SOCIAL_ACCOUNTS ? (
          <Button variant="secondary" size="md" icon={LuPlus} onClick={() => setAccounts([...accounts, { ...emptySocial(), key: nextKey.current++ }])}>
            Add another account
          </Button>
        ) : null}
      </FormSection>

      <FormSection icon={LuMegaphone} title="3. What you can offer" description="Posts, reels, videos or stories you would make.">
        <OfferField id="inf" value={profile} onChange={setProfile} />
      </FormSection>

      <Button type="submit" size="xl" fullWidth loading={submitting} iconRight={LuArrowRight}>
        {submitting ? "Sending application" : "Send application"}
      </Button>
    </form>
  );
}
