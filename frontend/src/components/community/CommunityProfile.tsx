"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { LuCheck, LuCrown, LuLink, LuMessageCircle, LuSearch, LuSettings, LuShieldCheck } from "react-icons/lu";
import { leaveCommunityAction } from "@/app/actions/community";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import JoinDialog from "@/components/community/JoinDialog";
import TrainingCheckIn from "@/components/community/TrainingCheckIn";
import { AboutPanel, CommunityHeader, CommunityTabs, JoinAction, accountRole, manageHref, plural, profileHref } from "@/components/community/CommunityParts";
import { useCommunityLive } from "@/components/community/useCommunityLive";
import { Alert, Avatar, Chip, dangerOutline, field, formatDate, primary, roleLabel, secondary } from "@/components/community/ui";
import type { ApiCommunityDetail, ApiCommunityMember, ApiMyTraining } from "@/lib/api";

export type ProfileTab = "about" | "members";

interface Props {
  community: ApiCommunityDetail;
  /** Null when I am not a member. */
  members: ApiCommunityMember[] | null;
  loadError: string | null;
  tab: ProfileTab;
  /** Members only, on the About tab. */
  training: ApiMyTraining | null;
}

/**
 * A community as its members and visitors see it, like a group's "Group info" screen:
 * about, who is in it, and the actions a person takes for themself (open the chat, join, share, leave).
 * Running the community (members, requests, settings) lives in the user panel, reached from "Manage community".
 */
export default function CommunityProfile({ community: c, members, loadError, tab, training }: Props) {
  const router = useRouter();
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, startTransition] = useTransition();

  // Answers, removals and edits arrive live: re-read the page when one does.
  useCommunityLive(() => router.refresh());

  const isOwner = c.myRole === "OWNER";
  const isManager = isOwner || c.myRole === "ADMIN";
  const isMember = c.myRole !== null;

  const tabs: Array<{ id: ProfileTab; label: string; badge?: number }> = [
    { id: "about", label: "About" },
    ...(isMember ? [{ id: "members" as const, label: "Members", badge: c.memberCount }] : []),
  ];

  async function share() {
    const url = `${window.location.origin}${profileHref(c.id)}`;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: c.name, text: `Join ${c.name} on Rajgir Marathon`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The person closed the share sheet, or the clipboard is blocked: nothing to do.
    }
  }

  function leave() {
    setLeaveError(null);
    startTransition(async () => {
      const res = await leaveCommunityAction(c.id);
      if (!res.success) return setLeaveError(res.error ?? "Could not leave the community.");
      router.push("/community");
    });
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {loadError ? <Alert tone="bad">{loadError}</Alert> : null}

      {/* While a session is open, marking attendance is why a member is here: it goes first. */}
      {training?.open ? <TrainingCheckIn communityId={c.id} training={training} /> : null}

      <CommunityHeader
        community={c}
        actions={
          <>
            {c.channelId ? (
              <Link href={`/chat?c=${c.channelId}`} className={primary}>
                <LuMessageCircle className="h-4 w-4" aria-hidden /> Open group chat
              </Link>
            ) : null}
            {!isMember ? <JoinAction community={c} onRequest={() => setJoining(true)} /> : null}
            {isManager ? (
              <Link href={manageHref(c.id)} className={secondary}>
                <LuSettings className="h-4 w-4" aria-hidden /> Manage community
                {c.pendingRequests > 0 ? <span className="rounded-full bg-[var(--rd-accent)] px-1.5 text-[12px] leading-5 text-white">{c.pendingRequests}</span> : null}
              </Link>
            ) : null}
            {c.visibility === "PUBLIC" && !c.frozen ? (
              <button type="button" onClick={() => void share()} className={secondary}>
                {copied ? <LuCheck className="h-4 w-4" aria-hidden /> : <LuLink className="h-4 w-4" aria-hidden />}
                {copied ? "Link copied" : "Share link"}
              </button>
            ) : null}
            {isMember && !isOwner ? (
              <button type="button" onClick={() => setLeaving(true)} className={dangerOutline}>
                Leave community
              </button>
            ) : null}
          </>
        }
      />

      <CommunityTabs label="Community sections" tabs={tabs} active={tab} href={(id) => (id === "about" ? profileHref(c.id) : `${profileHref(c.id)}?tab=${id}`)} />

      {tab === "about" && training && !training.open ? <TrainingCheckIn communityId={c.id} training={training} /> : null}
      {tab === "about" ? <AboutPanel community={c} /> : null}
      {tab === "members" && members ? <MemberList community={c} members={members} canManage={isManager} /> : null}

      {joining ? <JoinDialog community={c} onClose={() => setJoining(false)} /> : null}
      {leaving ? (
        <ConfirmDialog
          danger
          title="Leave this community?"
          message={leaveError ?? `You will lose access to the group chat for "${c.name}". ${c.visibility === "PUBLIC" ? "You can ask to join again later." : "Only the owner can add you back."}`}
          confirmLabel={busy ? "Please wait..." : "Leave"}
          onCancel={() => {
            setLeaving(false);
            setLeaveError(null);
          }}
          onConfirm={leave}
        />
      ) : null}
    </div>
  );
}

/** Who is in the community, read-only. Managers are pointed to the panel to change it. */
function MemberList({ community: c, members, canManage }: { community: ApiCommunityDetail; members: ApiCommunityMember[]; canManage: boolean }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const shown = useMemo(() => (term ? members.filter((m) => m.name.toLowerCase().includes(term)) : members), [members, term]);

  return (
    <section className="rounded-xl border border-[var(--rd-line)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[var(--rd-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-[15px] font-semibold">{plural(c.memberCount, "member")}</h2>
          <p className="text-[12px] text-[var(--rd-mute)]">
            {canManage ? (
              <>
                To add, remove or promote members,{" "}
                <Link href={manageHref(c.id)} className="font-medium text-[var(--rd-accent)] hover:underline">
                  manage the community
                </Link>
                .
              </>
            ) : (
              `Limit ${c.maxMembers}`
            )}
          </p>
        </div>
        <label className="relative block sm:w-64">
          <span className="sr-only">Search members</span>
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members" className={`${field} pl-9`} />
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="px-4 py-10 text-center text-[14px] text-[var(--rd-mute)]">{term ? "No members match your search." : "No members yet."}</p>
      ) : (
        <ul className="divide-y divide-[var(--rd-line)]">
          {shown.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <Avatar name={m.name} size="sm" src={m.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-[14px] font-medium text-[var(--rd-ink)]">{m.name}</span>
                  {m.memberRole !== "MEMBER" ? (
                    <Chip tone={m.memberRole === "OWNER" ? "accent" : "good"}>
                      {m.memberRole === "OWNER" ? <LuCrown className="h-3 w-3" aria-hidden /> : <LuShieldCheck className="h-3 w-3" aria-hidden />}
                      {roleLabel(m.memberRole)}
                    </Chip>
                  ) : null}
                </p>
                <p className="truncate text-[12px] capitalize text-[var(--rd-mute)]">
                  {accountRole(m.role)} · joined {formatDate(m.joinedAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
