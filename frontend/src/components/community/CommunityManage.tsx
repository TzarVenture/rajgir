"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { LuCrown, LuEllipsisVertical, LuExternalLink, LuMessageCircle, LuSearch, LuShieldCheck, LuUserPlus } from "react-icons/lu";
import {
  addCommunityMembersAction,
  decideJoinRequestAction,
  deleteCommunityAction,
  loadEligibleCommunityRunnersAction,
  removeMemberAction,
  requestLimitIncreaseAction,
  setMemberRoleAction,
  updateCommunityAction,
} from "@/app/actions/community";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import AttendancePanel from "@/components/community/AttendancePanel";
import { InfoFields, infoError, type InfoValues } from "@/components/community/CommunityForm";
import { CommunityHeader, CommunityTabs, MAX_LIMIT, accountRole, manageHref, plural, profileHref } from "@/components/community/CommunityParts";
import { GroundFields, fromDraft, groundError, sameGround, toDraft, type GroundDraft } from "@/components/community/Grounds";
import RunnerPicker from "@/components/community/RunnerPicker";
import { useCommunityLive } from "@/components/community/useCommunityLive";
import {
  Alert,
  Avatar,
  Chip,
  ChoiceCards,
  Field,
  Modal,
  POSTING_OPTIONS,
  SeatBar,
  VISIBILITY_OPTIONS,
  dangerOutline,
  field,
  formatDate,
  primary,
  roleLabel,
  secondary,
  textarea,
} from "@/components/community/ui";
import type { ApiCommunityDetail, ApiCommunityMember, ApiCommunityVisibility, ApiEligibleCommunityRunner, ApiJoinRequest, ApiTrainingReport } from "@/lib/api";

export type ManageTab = "members" | "requests" | "attendance" | "settings";

interface Props {
  community: ApiCommunityDetail;
  members: ApiCommunityMember[];
  requests: ApiJoinRequest[];
  loadError: string | null;
  tab: ManageTab;
  justCreated: boolean;
  /** Runners added when it was created (from ?added=). */
  added: number;
  /** Loaded only for the attendance tab. */
  training: { report: ApiTrainingReport | null; error: string | null; days: number } | null;
}

/**
 * Running one community, in the user panel: members, join requests and settings. Owners and admins only.
 * Taking part (the chat, the member-facing profile) stays on /community and /chat.
 */
export default function CommunityManage({ community: c, members, requests, loadError, tab, justCreated, added, training }: Props) {
  const router = useRouter();
  // Requests, answers, removals, role changes and edits arrive live: re-read the page when one does.
  useCommunityLive(() => router.refresh());

  const seatsLeft = Math.max(c.maxMembers - c.memberCount, 0);
  const tabs: Array<{ id: ManageTab; label: string; badge?: number; urgent?: boolean }> = [
    { id: "attendance", label: "Attendance" },
    { id: "members", label: "Members", badge: c.memberCount },
    { id: "requests", label: "Join requests", badge: c.pendingRequests, urgent: true },
    { id: "settings", label: "Settings" },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {justCreated ? (
        <Alert tone="good">
          Your community is ready and the group chat is open.{added > 0 ? ` ${plural(added, "runner")} from your roster joined.` : " Add runners from your roster below, or share the link if it is public."}
        </Alert>
      ) : null}
      {loadError ? <Alert tone="bad">{loadError}</Alert> : null}

      {/* Single consistent, compact header across every tab (no jumping height or shifting buttons). */}
      <header className="flex flex-col gap-3 rounded-xl border border-[var(--rd-line)] bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar name={c.name} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-[18px] font-semibold leading-6 text-[var(--rd-ink)] sm:text-[20px]">{c.name}</h1>
              <Chip tone="ink">{c.visibility === "PRIVATE" ? "Private" : "Public"}</Chip>
              {c.myRole ? (
                <Chip tone="accent">
                  {c.myRole === "OWNER" ? <LuCrown className="h-3 w-3" aria-hidden /> : <LuShieldCheck className="h-3 w-3" aria-hidden />}
                  {roleLabel(c.myRole)}
                </Chip>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-[var(--rd-text)]">
              {c.clubName} · {c.city} · {c.memberCount} / {c.maxMembers} members
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {c.channelId ? (
            <Link href={`/chat?c=${c.channelId}`} className={primary}>
              <LuMessageCircle className="h-4 w-4" aria-hidden /> Open Chat
            </Link>
          ) : null}
          <Link href={profileHref(c.id)} className={secondary}>
            <LuExternalLink className="h-4 w-4" aria-hidden /> View page
          </Link>
        </div>
      </header>

      <CommunityTabs label="Manage community" tabs={tabs} active={tab} href={(id) => manageHref(c.id, id)} />

      {tab === "members" ? <MembersPanel community={c} members={members} /> : null}
      {tab === "requests" ? <RequestsPanel community={c} requests={requests} seatsLeft={seatsLeft} /> : null}
      {tab === "attendance" && training?.report ? <AttendancePanel community={c} report={training.report} days={training.days} /> : null}
      {tab === "attendance" && !training?.report ? <Alert tone="bad">{training?.error ?? "Attendance could not be loaded."}</Alert> : null}
      {tab === "settings" ? <SettingsPanel community={c} /> : null}
    </div>
  );
}

// ---------- Members ----------

function MembersPanel({ community: c, members }: { community: ApiCommunityDetail; members: ApiCommunityMember[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "remove" | "admin" | "dismiss"; member: ApiCommunityMember } | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isOwner = c.myRole === "OWNER";
  const isManager = isOwner || c.myRole === "ADMIN";
  const term = q.trim().toLowerCase();
  const shown = useMemo(() => (term ? members.filter((m) => m.name.toLowerCase().includes(term)) : members), [members, term]);

  /** What I may do to this person: the owner manages everyone else; an admin removes ordinary members only. */
  function actionsFor(m: ApiCommunityMember): Array<{ kind: "remove" | "admin" | "dismiss"; label: string }> {
    if (m.memberRole === "OWNER" || !isManager) return [];
    const out: Array<{ kind: "remove" | "admin" | "dismiss"; label: string }> = [];
    if (isOwner) out.push(m.memberRole === "ADMIN" ? { kind: "dismiss", label: "Dismiss as admin" } : { kind: "admin", label: "Make admin" });
    if (isOwner || m.memberRole === "MEMBER") out.push({ kind: "remove", label: "Remove from community" });
    return out;
  }

  async function run(kind: "remove" | "admin" | "dismiss", m: ApiCommunityMember) {
    setConfirm(null);
    setBusyId(m.id);
    setError(null);
    const res = kind === "remove" ? await removeMemberAction(c.id, m.id) : await setMemberRoleAction(c.id, m.id, kind === "admin" ? "ADMIN" : "MEMBER");
    setBusyId(null);
    if (!res.success) return setError(res.error ?? "Something went wrong. Try again.");
    router.refresh();
  }

  return (
    <section className="rounded-xl border border-[var(--rd-line)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[var(--rd-line)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-[15px] font-semibold">{plural(c.memberCount, "member")}</h2>
          <p className="text-[12px] text-[var(--rd-mute)]">
            {c.maxMembers - c.memberCount > 0 ? `${plural(c.maxMembers - c.memberCount, "place")} left of ${c.maxMembers}` : `Full (${c.maxMembers})`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block sm:w-64">
            <span className="sr-only">Search members</span>
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members" className={`${field} pl-9`} />
          </label>
          {isOwner ? (
            <button type="button" disabled={c.frozen} onClick={() => setAdding(true)} className={primary}>
              <LuUserPlus className="h-4 w-4" aria-hidden /> Add runners
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="px-4 pt-3 sm:px-5">
          <Alert tone="bad">{error}</Alert>
        </div>
      ) : null}

      {shown.length === 0 ? (
        <p className="px-4 py-10 text-center text-[14px] text-[var(--rd-mute)]">{term ? "No members match your search." : "No members yet."}</p>
      ) : (
        <ul className="divide-y divide-[var(--rd-line)]">
          {shown.map((m) => {
            const actions = actionsFor(m);
            return (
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
                {actions.length > 0 ? (
                  <RowMenu
                    label={`Actions for ${m.name}`}
                    open={menuFor === m.id}
                    busy={busyId === m.id}
                    onToggle={(open) => setMenuFor(open ? m.id : null)}
                    items={actions.map((a) => ({
                      label: a.label,
                      danger: a.kind === "remove",
                      onSelect: () => {
                        setMenuFor(null);
                        setConfirm({ kind: a.kind, member: m });
                      },
                    }))}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {confirm ? (
        <ConfirmDialog
          danger={confirm.kind !== "admin"}
          title={confirm.kind === "remove" ? `Remove ${confirm.member.name}?` : confirm.kind === "admin" ? `Make ${confirm.member.name} an admin?` : `Dismiss ${confirm.member.name} as admin?`}
          message={
            confirm.kind === "remove"
              ? "They will lose access to the group chat right away."
              : confirm.kind === "admin"
                ? "Admins can answer join requests, remove members, edit the group info and remove messages in the group chat."
                : "They stay in the community as a regular member."
          }
          confirmLabel={confirm.kind === "remove" ? "Remove" : confirm.kind === "admin" ? "Make admin" : "Dismiss"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void run(confirm.kind, confirm.member)}
        />
      ) : null}
      {adding ? <AddRunnersDialog community={c} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

/** A small "⋮" menu for one row. Closes on outside click or Escape. */
function RowMenu({ label, open, busy, onToggle, items }: { label: string; open: boolean; busy: boolean; onToggle: (open: boolean) => void; items: Array<{ label: string; danger?: boolean; onSelect: () => void }> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onToggle(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onToggle(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onToggle]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => onToggle(!open)}
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[var(--rd-text)] hover:bg-[var(--rd-soft)] disabled:opacity-50"
      >
        <LuEllipsisVertical className="h-5 w-5" aria-hidden />
      </button>
      {open ? (
        <ul role="menu" className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-lg border border-[var(--rd-line)] bg-white py-1 shadow-lg">
          {items.map((it) => (
            <li key={it.label} role="none">
              <button type="button" role="menuitem" onClick={it.onSelect} className={`block w-full cursor-pointer px-3 py-2.5 text-left text-[14px] hover:bg-[var(--rd-soft)] ${it.danger ? "text-[#B4141A]" : "text-[var(--rd-ink)]"}`}>
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Owner adds runners from their own roster: searchable checklist, never more than the free places. */
function AddRunnersDialog({ community: c, onClose }: { community: ApiCommunityDetail; onClose: () => void }) {
  const router = useRouter();
  const [runners, setRunners] = useState<ApiEligibleCommunityRunner[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const seatsLeft = Math.max(c.maxMembers - c.memberCount, 0);

  useEffect(() => {
    let cancelled = false;
    loadEligibleCommunityRunnersAction(c.id).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setRunners(res.data.runners);
      else setError(res.error ?? "Could not load your registered runners.");
    });
    return () => {
      cancelled = true;
    };
  }, [c.id]);

  const tooMany = selected.size > seatsLeft;

  function add() {
    if (selected.size === 0 || tooMany) return;
    setError(null);
    startTransition(async () => {
      const res = await addCommunityMembersAction(c.id, [...selected]);
      if (!res.success) return setError(res.error ?? "Could not add the selected runners.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal
      wide
      title="Add your registered runners"
      subtitle={seatsLeft === 0 ? "The community is full." : `${plural(seatsLeft, "place")} left of ${c.maxMembers}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondary}>
            Cancel
          </button>
          <button type="button" disabled={busy || selected.size === 0 || tooMany || seatsLeft === 0} onClick={add} className={primary}>
            {busy ? "Adding..." : `Add ${selected.size > 0 ? selected.size : ""} ${selected.size === 1 ? "runner" : "runners"}`.replace(/\s+/g, " ")}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <Alert tone="bad">{error}</Alert> : null}
        {seatsLeft === 0 ? <Alert tone="warn">Remove members or request a higher member limit in Settings to add more runners.</Alert> : null}
        {runners === null && !error ? <p className="py-6 text-center text-[13px] text-[var(--rd-mute)]">Loading your runners...</p> : null}
        {runners ? (
          <RunnerPicker
            variant="inline"
            runners={runners}
            selected={selected}
            onChange={setSelected}
            limit={seatsLeft}
            disabled={busy || seatsLeft === 0}
            emptyText="All of your registered runners are already in this community, or you have not registered any runners yet."
          />
        ) : null}
      </div>
    </Modal>
  );
}

// ---------- Requests ----------

function RequestsPanel({ community: c, requests, seatsLeft }: { community: ApiCommunityDetail; requests: ApiJoinRequest[]; seatsLeft: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    setError(null);
    const res = await decideJoinRequestAction(id, approve);
    setBusyId(null);
    if (!res.success) return setError(res.error ?? "Could not answer the request.");
    router.refresh();
  }

  return (
    <section className="space-y-3">
      {c.visibility === "PRIVATE" ? <Alert tone="info">This community is private, so it takes no join requests. Add runners from the Members tab.</Alert> : null}
      {seatsLeft === 0 && requests.length > 0 ? (
        <Alert tone="warn">The community is full ({c.maxMembers} members). Remove members or request a higher member limit before approving.</Alert>
      ) : null}
      {error ? <Alert tone="bad">{error}</Alert> : null}
      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--rd-line)] bg-white px-4 py-10 text-center text-[14px] text-[var(--rd-mute)]">No requests waiting.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-col rounded-xl border border-[var(--rd-line)] bg-white p-4">
              <div className="flex items-start gap-3">
                <Avatar name={r.person.name} size="sm" src={r.person.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{r.person.name}</p>
                  <p className="text-[12px] capitalize text-[var(--rd-mute)]">
                    {accountRole(r.person.role)} · asked {formatDate(r.createdAt)}
                  </p>
                </div>
              </div>
              {r.note ? <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-[var(--rd-soft)] px-3 py-2 text-[13px] text-[var(--rd-text)]">{r.note}</p> : null}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-auto sm:pt-3">
                <button type="button" disabled={busyId === r.id} onClick={() => void decide(r.id, false)} className={secondary}>
                  Reject
                </button>
                <button type="button" disabled={busyId === r.id || seatsLeft === 0 || c.frozen} onClick={() => void decide(r.id, true)} className={primary}>
                  Approve
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Settings ----------

function SettingsCard({ title, description, children, tone }: { title: string; description?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section className={`rounded-xl border bg-white p-4 sm:p-6 ${tone === "danger" ? "border-[#F3C5C7]" : "border-[var(--rd-line)]"}`}>
      <h2 className={`text-[16px] font-semibold ${tone === "danger" ? "text-[#B4141A]" : ""}`}>{title}</h2>
      {description ? <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function SaveBar({ dirty, busy, onReset, label = "Save changes" }: { dirty: boolean; busy: boolean; onReset: () => void; label?: string }) {
  return (
    <div className="mt-5 flex flex-col-reverse gap-2 border-t border-[var(--rd-line)] pt-4 sm:flex-row sm:items-center sm:justify-end">
      {dirty ? (
        <button type="button" onClick={onReset} disabled={busy} className={secondary}>
          Discard
        </button>
      ) : null}
      <button type="submit" disabled={!dirty || busy} className={primary}>
        {busy ? "Saving..." : label}
      </button>
    </div>
  );
}

function SettingsPanel({ community: c }: { community: ApiCommunityDetail }) {
  const isOwner = c.myRole === "OWNER";
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6">
      {/* Section index: a sticky side list on wide screens. */}
      <nav aria-label="Settings sections" className="hidden lg:block">
        <ul className="sticky top-24 space-y-1 text-[14px]">
          {[
            ["group-info", "Group info"],
            ["ground", "Where you run"],
            ...(isOwner ? [["privacy", "Privacy & permissions"], ["limit", "Member limit"], ["danger", "Delete community"]] : []),
          ].map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-lg px-3 py-2 text-[var(--rd-text)] hover:bg-white hover:text-[var(--rd-ink)]">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        {c.frozen ? <Alert tone="bad">Settings are locked while the community is frozen. You can still remove members or delete it.</Alert> : null}
        <div id="group-info" className="scroll-mt-24">
          <GroupInfoSettings community={c} />
        </div>
        <div id="ground" className="scroll-mt-24">
          <GroundSettings community={c} />
        </div>
        {isOwner ? (
          <>
            <div id="privacy" className="scroll-mt-24">
              <PrivacySettings community={c} />
            </div>
            <div id="limit" className="scroll-mt-24">
              <LimitSettings community={c} />
            </div>
            <div id="danger" className="scroll-mt-24">
              <DangerZone community={c} />
            </div>
          </>
        ) : (
          <Alert tone="info">As an admin you can edit the group info and the ground where the group runs. Only the owner changes privacy, who can send messages, the member limit, or deletes the community.</Alert>
        )}
      </div>
    </div>
  );
}

/** The ground where the group runs (one per community); owner and admins. */
function GroundSettings({ community: c }: { community: ApiCommunityDetail }) {
  const router = useRouter();
  const [initial, setInitial] = useState<GroundDraft>(() => toDraft(c.ground));
  const [ground, setGround] = useState<GroundDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, startTransition] = useTransition();
  const dirty = !sameGround(ground, initial);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = groundError(ground);
    if (problem) return setError(problem);
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const res = await updateCommunityAction(c.id, { ground: fromDraft(ground) });
      if (!res.success) return setError(res.error ?? "Could not save the ground.");
      setInitial(ground);
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <SettingsCard title="Where you run" description="The ground where the group runs. It is shown on the community page and in Discover.">
      <form onSubmit={submit} noValidate>
        {c.ground === null ? (
          <div className="mb-3">
            <Alert tone="warn">This community does not show where it runs yet. Add the ground so members know where to meet.</Alert>
          </div>
        ) : null}
        <GroundFields
          value={ground}
          onChange={(v) => {
            setGround(v);
            setSaved(false);
          }}
          disabled={busy || c.frozen}
        />
        <div className="mt-3 space-y-2">
          {error ? <Alert tone="bad">{error}</Alert> : null}
          {saved && !dirty ? <Alert tone="good">Saved.</Alert> : null}
        </div>
        <SaveBar dirty={dirty && !c.frozen} busy={busy} onReset={() => setGround(initial)} label="Save ground" />
      </form>
    </SettingsCard>
  );
}

function GroupInfoSettings({ community: c }: { community: ApiCommunityDetail }) {
  const router = useRouter();
  const initial: InfoValues = { name: c.name, city: c.city, focus: c.focus ?? "", description: c.description };
  const [info, setInfo] = useState<InfoValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, startTransition] = useTransition();
  const dirty = (Object.keys(initial) as Array<keyof InfoValues>).some((k) => info[k].trim() !== initial[k].trim());

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = infoError(info);
    if (problem) return setError(problem);
    setError(null);
    setSaved(false);
    // Send only what changed, so an admin's edit never touches the owner's settings.
    const changes: Partial<Record<keyof InfoValues, string>> = {};
    for (const k of Object.keys(initial) as Array<keyof InfoValues>) if (info[k].trim() !== initial[k].trim()) changes[k] = info[k].trim();
    startTransition(async () => {
      const res = await updateCommunityAction(c.id, changes);
      if (!res.success) return setError(res.error ?? "Could not save your changes.");
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <SettingsCard title="Group info" description="Name, city, focus and description. The group chat name follows.">
      <form onSubmit={submit} noValidate>
        <InfoFields
          value={info}
          onChange={(v) => {
            setInfo(v);
            setSaved(false);
          }}
          disabled={busy || c.frozen}
        />
        <div className="mt-3 space-y-2">
          {error ? <Alert tone="bad">{error}</Alert> : null}
          {saved && !dirty ? <Alert tone="good">Saved.</Alert> : null}
        </div>
        <SaveBar dirty={dirty && !c.frozen} busy={busy} onReset={() => setInfo(initial)} />
      </form>
    </SettingsCard>
  );
}

function PrivacySettings({ community: c }: { community: ApiCommunityDetail }) {
  const router = useRouter();
  const [visibility, setVisibility] = useState<ApiCommunityVisibility>(c.visibility);
  const [adminsOnlyPost, setAdminsOnlyPost] = useState(c.adminsOnlyPost);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, startTransition] = useTransition();
  const dirty = visibility !== c.visibility || adminsOnlyPost !== c.adminsOnlyPost;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const res = await updateCommunityAction(c.id, {
        ...(visibility !== c.visibility ? { visibility } : {}),
        ...(adminsOnlyPost !== c.adminsOnlyPost ? { adminsOnlyPost } : {}),
      });
      if (!res.success) return setError(res.error ?? "Could not save your changes.");
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <SettingsCard title="Privacy & permissions" description="Who can find and join, and who can send messages in the group chat.">
      <form onSubmit={submit} className="space-y-5">
        <ChoiceCards legend="Who can find and join" name="settings-visibility" options={VISIBILITY_OPTIONS} value={visibility} onChange={setVisibility} disabled={busy || c.frozen} />
        {visibility === "PRIVATE" && c.visibility === "PUBLIC" && c.pendingRequests > 0 ? (
          <Alert tone="warn">Making it private declines the {plural(c.pendingRequests, "open join request")}.</Alert>
        ) : null}
        <ChoiceCards legend="Who can send messages" name="settings-posting" options={POSTING_OPTIONS} value={adminsOnlyPost} onChange={setAdminsOnlyPost} disabled={busy || c.frozen} />
        {error ? <Alert tone="bad">{error}</Alert> : null}
        {saved && !dirty ? <Alert tone="good">Saved.</Alert> : null}
        <SaveBar
          dirty={dirty && !c.frozen}
          busy={busy}
          onReset={() => {
            setVisibility(c.visibility);
            setAdminsOnlyPost(c.adminsOnlyPost);
          }}
        />
      </form>
    </SettingsCard>
  );
}

function LimitSettings({ community: c }: { community: ApiCommunityDetail }) {
  const router = useRouter();
  const appeal = c.limitAppeal;
  const pending = appeal?.status === "PENDING";
  const [mode, setMode] = useState<"closed" | "create" | "update">("closed");
  const open = mode !== "closed";
  const [requested, setRequested] = useState(String(Math.min(c.maxMembers + 50, MAX_LIMIT)));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function start(next: "create" | "update") {
    setError(null);
    setRequested(String(next === "update" && appeal?.requested ? appeal.requested : Math.min(c.maxMembers + 50, MAX_LIMIT)));
    setReason(next === "update" ? (appeal?.reason ?? "") : "");
    setMode(next);
  }

  function withdraw() {
    if (!window.confirm("Withdraw your request for a higher member limit?")) return;
    setError(null);
    startTransition(async () => {
      const res = await requestLimitIncreaseAction(c.id, 0, "", "withdraw");
      if (!res.success) return setError(res.error ?? "Could not withdraw your request.");
      router.refresh();
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "closed") return;
    setError(null);
    const n = Number.parseInt(requested, 10);
    if (!Number.isInteger(n) || n <= c.maxMembers) return setError(`Ask for more than the current limit of ${c.maxMembers}.`);
    if (n > MAX_LIMIT) return setError(`A community can have at most ${MAX_LIMIT} members.`);
    if (reason.trim().length < 10) return setError("Explain why you need more members in 10 to 500 characters.");
    startTransition(async () => {
      const res = await requestLimitIncreaseAction(c.id, n, reason.trim(), mode);
      if (!res.success) return setError(res.error ?? "Could not send your request.");
      setMode("closed");
      setReason("");
      router.refresh();
    });
  }

  return (
    <SettingsCard title="Member limit" description={`Every community starts with ${100} places, you included. The organisers can raise it up to ${MAX_LIMIT}.`}>
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className="font-medium">
          {c.memberCount} of {c.maxMembers} places used
        </span>
        <span className="text-[13px] text-[var(--rd-mute)]">{Math.max(c.maxMembers - c.memberCount, 0)} left</span>
      </div>
      <div className="mt-2">
        <SeatBar used={c.memberCount} max={c.maxMembers} />
      </div>

      {appeal && appeal.status !== "NONE" ? (
        <div className="mt-4">
          <Alert tone={appeal.status === "REJECTED" ? "bad" : appeal.status === "APPROVED" ? "good" : "warn"}>
            {appeal.status === "PENDING"
              ? `You asked for ${appeal.requested} places${appeal.submittedAt ? ` on ${formatDate(appeal.submittedAt)}` : ""}. The organisers will reply soon.`
              : appeal.status === "APPROVED"
                ? `Your last request was approved. The limit is now ${c.maxMembers}.`
                : `Your request for ${appeal.requested} places was declined. You can ask again with more detail.`}
          </Alert>
        </div>
      ) : null}

      {pending && appeal?.reason && !open ? <p className="mt-2 text-[13px] text-[var(--rd-text)]">Your reason: {appeal.reason}</p> : null}
      {error && !open ? (
        <div className="mt-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      ) : null}

      {c.maxMembers >= MAX_LIMIT && !pending ? (
        <p className="mt-4 text-[13px] text-[var(--rd-mute)]">This community already has the highest limit ({MAX_LIMIT}).</p>
      ) : open ? (
        <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
          <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
            <Field label="New member limit" hint={`More than ${c.maxMembers}, at most ${MAX_LIMIT}.`}>
              <input type="number" inputMode="numeric" min={c.maxMembers + 1} max={MAX_LIMIT} value={requested} onChange={(e) => setRequested(e.target.value)} required className={field} />
            </Field>
            <Field label="Why do you need more places?" count={reason.length} max={500}>
              <textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 500))} required minLength={10} maxLength={500} rows={3} placeholder="For example: all 140 of our registered runners train together." className={textarea} />
            </Field>
          </div>
          {error ? <Alert tone="bad">{error}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setMode("closed")} disabled={busy} className={secondary}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={primary}>
              {busy ? "Saving..." : mode === "update" ? "Save changes" : "Send request"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {pending ? (
            <>
              <button type="button" disabled={busy} onClick={() => start("update")} className={secondary}>
                Edit request
              </button>
              <button type="button" disabled={busy} onClick={withdraw} className={secondary}>
                {busy ? "Withdrawing..." : "Withdraw request"}
              </button>
            </>
          ) : (
            <button type="button" disabled={c.frozen} onClick={() => start("create")} className={secondary}>
              Request a higher limit
            </button>
          )}
        </div>
      )}
    </SettingsCard>
  );
}

function DangerZone({ community: c }: { community: ApiCommunityDetail }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      const res = await deleteCommunityAction(c.id);
      if (!res.success) return setError(res.error ?? "Could not delete the community.");
      router.push("/dashboard/communities");
    });
  }

  return (
    <SettingsCard tone="danger" title="Delete community" description="The community and its group chat close for everyone. Messages are kept privately for the organisers' moderation records. You can start a new community afterwards.">
      <button type="button" onClick={() => setConfirming(true)} className={dangerOutline}>
        Delete community
      </button>
      {confirming ? (
        <ConfirmDialog
          danger
          title="Delete this community?"
          message={error ?? `"${c.name}" and its group chat will close for all ${plural(c.memberCount, "member")}. This cannot be undone.`}
          confirmLabel={busy ? "Deleting..." : "Delete community"}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
          onConfirm={remove}
        />
      ) : null}
    </SettingsCard>
  );
}
