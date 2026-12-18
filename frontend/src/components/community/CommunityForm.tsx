"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LuInfo } from "react-icons/lu";
import { createCommunityAction } from "@/app/actions/community";
import type { ApiCommunityVisibility, ApiEligibleCommunityRunner } from "@/lib/api";
import { GroundFields, emptyGround, fromDraft, groundError, type GroundDraft } from "@/components/community/Grounds";
import RunnerPicker from "@/components/community/RunnerPicker";
import { Alert, ChoiceCards, Field, POSTING_OPTIONS, VISIBILITY_OPTIONS, field, primary, secondary, textarea } from "@/components/community/ui";

export interface InfoValues {
  name: string;
  city: string;
  focus: string;
  description: string;
}

export const INFO_LIMITS = { name: [3, 80], city: [2, 64], focus: [0, 64], description: [10, 500] } as const;

/** Client-side check with the same limits as the server, so mistakes show before a round trip. */
export function infoError(v: InfoValues): string | null {
  const t = (s: string) => s.trim().length;
  if (t(v.name) < 3 || t(v.name) > 80) return "Community name must be 3 to 80 characters.";
  if (t(v.city) < 2 || t(v.city) > 64) return "Enter the city (2 to 64 characters).";
  if (t(v.focus) > 64) return "Focus can be at most 64 characters.";
  if (t(v.description) < 10 || t(v.description) > 500) return "Describe the community in 10 to 500 characters.";
  return null;
}

/** Name, city, focus and description: used when creating and in Settings → Group info. */
export function InfoFields({ value, onChange, disabled }: { value: InfoValues; onChange: (v: InfoValues) => void; disabled?: boolean }) {
  const set = (k: keyof InfoValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Community name" count={value.name.length} max={80} className="md:col-span-2">
        <input value={value.name} onChange={set("name")} required minLength={3} maxLength={80} disabled={disabled} placeholder="e.g. Rajgir Road Runners" className={field} />
      </Field>
      <Field label="City" count={value.city.length} max={64}>
        <input value={value.city} onChange={set("city")} required minLength={2} maxLength={64} disabled={disabled} placeholder="e.g. Patna" className={field} />
      </Field>
      <Field label="Focus (optional)" count={value.focus.length} max={64}>
        <input value={value.focus} onChange={set("focus")} maxLength={64} disabled={disabled} placeholder="e.g. Weekend long runs" className={field} />
      </Field>
      <Field label="Description" count={value.description.length} max={500} hint="Shown on the community page and in Discover." className="md:col-span-2">
        <textarea value={value.description} onChange={set("description")} required minLength={10} maxLength={500} rows={4} disabled={disabled} placeholder="What the community is for, when you train, who should join." className={textarea} />
      </Field>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
      <h2 className="text-[16px] font-semibold text-[var(--rd-ink)]">{title}</h2>
      {description ? <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A new community's seats, the owner included. */
const NEW_COMMUNITY_SEATS = 100;

/** Create a community: group info, where it runs, who can join, who is in it (picked from the roster), who can send messages. */
export default function CreateCommunityForm({ orgLabel, runners }: { orgLabel: string; runners: ApiEligibleCommunityRunner[] }) {
  const router = useRouter();
  const [info, setInfo] = useState<InfoValues>({ name: "", city: "", focus: "", description: "" });
  const [ground, setGround] = useState<GroundDraft>(emptyGround);
  const [visibility, setVisibility] = useState<ApiCommunityVisibility>("PUBLIC");
  const [adminsOnlyPost, setAdminsOnlyPost] = useState(false);
  const [members, setMembers] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const seats = NEW_COMMUNITY_SEATS - 1;
  const needsMembers = visibility === "PRIVATE" && members.size === 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = infoError(info);
    if (problem) return setError(problem);
    const groundProblem = groundError(ground);
    if (groundProblem) return setError(groundProblem);
    if (needsMembers) return setError("A private community needs at least one of your registered runners. Pick them under Members.");
    if (members.size > seats) return setError(`A new community holds ${NEW_COMMUNITY_SEATS} members, you included: select at most ${seats} runners.`);
    setError(null);
    startTransition(async () => {
      const res = await createCommunityAction({
        name: info.name.trim(),
        description: info.description.trim(),
        city: info.city.trim(),
        focus: info.focus.trim() || undefined,
        visibility,
        adminsOnlyPost,
        memberIds: [...members],
        ground: fromDraft(ground),
      });
      if (!res.success || !res.data) return setError(res.error ?? "Could not create the community.");
      router.push(`/dashboard/communities/${res.data.id}?created=1&added=${res.data.added}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 sm:space-y-5" noValidate>
      <p className="flex items-start gap-2 rounded-lg bg-white px-4 py-3 text-[13px] leading-5 text-[var(--rd-text)] ring-1 ring-[var(--rd-line)]">
        <LuInfo className="mt-0.5 h-4 w-4 shrink-0 text-[var(--rd-accent)]" aria-hidden />
        <span>
          The community belongs to {orgLabel} and carries its name. You choose which of your registered runners join; they share a group chat. It holds up to {NEW_COMMUNITY_SEATS} members, you included; you can ask the organisers for more later.
        </span>
      </p>

      <Section title="Group info" description="Members and people browsing Discover see this.">
        <InfoFields value={info} onChange={setInfo} disabled={busy} />
      </Section>

      <Section title="Where you run" description="The ground where your group runs. Members and people browsing Discover see it; add a Google Maps link so they can get directions.">
        <GroundFields value={ground} onChange={setGround} disabled={busy} />
      </Section>

      <Section title="Privacy" description="You can change this later in Settings.">
        <ChoiceCards legend="Who can find and join" name="visibility" options={VISIBILITY_OPTIONS} value={visibility} onChange={setVisibility} disabled={busy} />
      </Section>

      <Section
        title="Members"
        description={
          visibility === "PRIVATE"
            ? "Required for a private community: nobody else can ask to join it. Pick at least one of your registered runners."
            : "Optional: pick runners from your roster to add straight away. Others can ask to join; you can add more later."
        }
      >
        <RunnerPicker runners={runners} selected={members} onChange={setMembers} limit={seats} disabled={busy} label="Members" />
        {needsMembers && runners.length > 0 ? (
          <p className="mt-2 text-[12px] font-medium text-[#7A5B00]">Pick at least one runner for a private community.</p>
        ) : null}
      </Section>

      <Section title="Permissions" description="You can make trusted members admins after creating it.">
        <ChoiceCards legend="Who can send messages" name="posting" options={POSTING_OPTIONS} value={adminsOnlyPost} onChange={setAdminsOnlyPost} disabled={busy} />
      </Section>

      {error ? <Alert tone="bad">{error}</Alert> : null}

      {/* Sticky on phones so the main action is always in reach; inline from sm up. */}
      <div className="sticky bottom-0 -mx-4 flex flex-col-reverse gap-2 border-t border-[var(--rd-line)] bg-[var(--rd-soft)]/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <Link href="/dashboard/communities" className={secondary}>
          Cancel
        </Link>
        <button type="submit" disabled={busy || members.size > seats} className={primary}>
          {busy ? "Creating..." : members.size > 0 ? `Create with ${members.size} ${members.size === 1 ? "runner" : "runners"}` : "Create community"}
        </button>
      </div>
    </form>
  );
}
