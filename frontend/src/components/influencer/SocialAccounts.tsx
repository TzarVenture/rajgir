"use client";

import { useState } from "react";
import { LuCheck, LuExternalLink, LuPencil, LuPlus, LuRefreshCw, LuStar, LuTrash2 } from "react-icons/lu";
import type { ActionResult } from "@/app/actions/dashboard";
import type { ApiSocialAccount, ApiSocialAccountInput } from "@/lib/api";
import { formatDateTime } from "@/lib/event";
import { MAX_SOCIAL_ACCOUNTS, audienceWord, emptySocial, formatCount, platformLabel, socialDraft, socialInput, type SocialDraft } from "@/lib/influencers";
import { Badge, Button, Modal, Notice, buttonClasses } from "@/components/ui";
import { SocialAccountFields } from "./SocialAccountFields";
import { useRun } from "./useRun";

export interface SocialAccountActions {
  add: (input: ApiSocialAccountInput) => Promise<ActionResult>;
  update: (id: string, input: Partial<ApiSocialAccountInput> & { checked?: boolean }) => Promise<ActionResult>;
  remove: (id: string) => Promise<ActionResult>;
  /** Staff only: fetch the YouTube numbers again. */
  refresh?: (id: string) => Promise<ActionResult>;
}

/** Where a follower number came from and whether staff confirmed the account. */
export function NumberSource({ account }: { account: Pick<ApiSocialAccount, "source" | "checkedAt"> }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {account.source === "auto" ? <Badge tone="info">Auto</Badge> : null}
      {account.checkedAt ? <Badge tone="success">Checked by admin</Badge> : account.source !== "auto" ? <Badge tone="neutral">Entered by {account.source}</Badge> : null}
    </span>
  );
}

/** Add, edit, remove and pick the main social account. Used by the influencer and, with `staff`, in the admin console. */
export function SocialAccounts({
  accounts,
  actions,
  youtubeAuto,
  staff = false,
  readOnly = false,
}: {
  accounts: ApiSocialAccount[];
  actions: SocialAccountActions;
  youtubeAuto: boolean;
  staff?: boolean;
  readOnly?: boolean;
}) {
  const { pending, error, setError, run } = useRun();
  const [editing, setEditing] = useState<{ id: string | null; draft: SocialDraft } | null>(null);
  const [removing, setRemoving] = useState<ApiSocialAccount | null>(null);
  const [problem, setProblem] = useState("");

  function open(account?: ApiSocialAccount) {
    setProblem("");
    setError("");
    setEditing({ id: account?.id ?? null, draft: account ? socialDraft(account) : emptySocial() });
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const input = socialInput(editing.draft, { youtubeAuto, staff });
    if (input.ok === false) return setProblem(input.error);
    setProblem("");
    const { id } = editing;
    run(() => (id ? actions.update(id, input.value) : actions.add(input.value)), () => setEditing(null));
  }

  const message = problem || error;

  return (
    <div className="space-y-3">
      {message && !editing && !removing ? <Notice tone="error">{message}</Notice> : null}
      {accounts.length === 0 ? <p className="text-sm text-charcoal-500">No social accounts yet.</p> : null}

      <ul className="space-y-3">
        {accounts.map((a) => (
          <li key={a.id} className="rounded-card border border-charcoal-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-charcoal-900">
                  {platformLabel(a.platform)}
                  {a.isPrimary ? <Badge tone="brand">Main</Badge> : null}
                </p>
                <p className="mt-0.5 break-all text-sm text-charcoal-600">
                  {a.displayName ? `${a.displayName} · ` : ""}
                  {a.handle}
                </p>
              </div>
              <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                <LuExternalLink className="h-4 w-4" aria-hidden /> Open profile
              </a>
            </div>

            <dl className="mt-3 flex flex-wrap items-start gap-x-8 gap-y-2 text-sm">
              <div>
                <dt className="text-xs capitalize text-charcoal-500">{audienceWord(a.platform)}</dt>
                <dd className="flex flex-wrap items-center gap-2 font-semibold tabular-nums text-charcoal-900">
                  {formatCount(a.followers)} <NumberSource account={a} />
                </dd>
              </div>
              {a.avgReach != null ? (
                <div>
                  <dt className="text-xs text-charcoal-500">Average reach</dt>
                  <dd className="font-semibold tabular-nums text-charcoal-900">{formatCount(a.avgReach)}</dd>
                </div>
              ) : null}
              {a.totalViews != null ? (
                <div>
                  <dt className="text-xs text-charcoal-500">Total views</dt>
                  <dd className="font-semibold tabular-nums text-charcoal-900">{formatCount(a.totalViews)}</dd>
                </div>
              ) : null}
              {a.videoCount != null ? (
                <div>
                  <dt className="text-xs text-charcoal-500">Videos</dt>
                  <dd className="font-semibold tabular-nums text-charcoal-900">{formatCount(a.videoCount)}</dd>
                </div>
              ) : null}
            </dl>

            {a.fetchedAt && !a.fetchError ? <p className="mt-2 text-xs text-charcoal-500">Read from YouTube on {formatDateTime(a.fetchedAt)}</p> : null}
            {staff && a.fetchError ? <p className="mt-2 text-xs text-[#92400E]">YouTube: {a.fetchError}</p> : null}
            {staff && a.alsoClaimedBy?.length ? (
              <Notice tone="warning" className="mt-3">
                The same profile was also added by {a.alsoClaimedBy.join(", ")}. Check who it belongs to.
              </Notice>
            ) : null}

            {readOnly ? null : (
              <div className="mt-3 flex flex-wrap gap-2">
                {staff ? (
                  <Button size="sm" variant={a.checkedAt ? "secondary" : "primary"} icon={LuCheck} disabled={pending} onClick={() => run(() => actions.update(a.id, { checked: !a.checkedAt }))}>
                    {a.checkedAt ? "Mark as not checked" : "Mark as checked"}
                  </Button>
                ) : null}
                <Button size="sm" variant="secondary" icon={LuPencil} disabled={pending} onClick={() => open(a)}>
                  Edit
                </Button>
                {a.isPrimary ? null : (
                  <Button size="sm" variant="secondary" icon={LuStar} disabled={pending} onClick={() => run(() => actions.update(a.id, { isPrimary: true }))}>
                    Make main
                  </Button>
                )}
                {actions.refresh && a.platform === "YOUTUBE" && youtubeAuto ? (
                  <Button size="sm" variant="secondary" icon={LuRefreshCw} disabled={pending} onClick={() => run(() => actions.refresh!(a.id))}>
                    Fetch again
                  </Button>
                ) : null}
                {accounts.length > 1 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={LuTrash2}
                    disabled={pending}
                    onClick={() => {
                      setProblem("");
                      setError("");
                      setRemoving(a);
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>

      {readOnly || accounts.length >= MAX_SOCIAL_ACCOUNTS ? null : (
        <Button size="md" variant="secondary" icon={LuPlus} disabled={pending} onClick={() => open()}>
          Add social account
        </Button>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? "Edit social account" : "Add social account"} size="lg">
        {editing ? (
          <form onSubmit={save} className="space-y-4">
            {message ? <Notice tone="error">{message}</Notice> : null}
            <SocialAccountFields id="social-edit" value={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} youtubeAuto={youtubeAuto} staff={staff} />
            {!staff && editing.id && accounts.find((a) => a.id === editing.id)?.checkedAt ? (
              <p className="text-sm text-charcoal-600">The organisers checked this account. If you change it, they will check it again.</p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" disabled={pending} onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" size="md" loading={pending}>
                Save
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={Boolean(removing)} onClose={() => setRemoving(null)} title="Remove social account">
        {removing ? (
          <div className="space-y-4">
            {message ? <Notice tone="error">{message}</Notice> : null}
            <p className="text-sm text-charcoal-700">
              Remove {platformLabel(removing.platform)} ({removing.handle})?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" disabled={pending} onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button size="md" loading={pending} onClick={() => run(() => actions.remove(removing.id), () => setRemoving(null))}>
                Remove
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
