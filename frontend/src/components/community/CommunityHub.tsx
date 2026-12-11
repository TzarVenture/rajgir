"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { LuMapPin, LuMessageCircle, LuSearch, LuUsers, LuX } from "react-icons/lu";
import {
  createCommunityAction,
  decideJoinRequestAction,
  deleteCommunityAction,
  leaveCommunityAction,
  loadJoinRequestsAction,
  loadMembersAction,
  removeMemberAction,
  requestToJoinAction,
  updateCommunityAction,
} from "@/app/actions/community";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { Avatar } from "@/components/profile/Avatar";
import { useCommunityLive } from "@/components/community/useCommunityLive";
import type { ApiCommunity, ApiCommunityMember, ApiJoinRequest, ApiMyCommunity } from "@/lib/api";

interface Props {
  communities: ApiCommunity[];
  mine: ApiMyCommunity[];
  isCaptain: boolean;
  error: string | null;
}

const field = "h-10 w-full rounded-lg border border-[var(--rd-line)] bg-white px-3 text-[14px] text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15";
const primary = "h-10 cursor-pointer rounded-lg bg-[var(--rd-accent)] px-4 text-[14px] font-medium text-white transition hover:bg-[var(--rd-accent-dark)] disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "h-10 cursor-pointer rounded-lg border border-[var(--rd-line)] bg-white px-4 text-[14px] font-medium text-[var(--rd-ink)] transition hover:bg-[var(--rd-soft)] disabled:cursor-not-allowed disabled:opacity-50";

export default function CommunityHub({ communities, mine, isCaptain, error }: Props) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const [joining, setJoining] = useState<ApiCommunity | null>(null);
  // Dialogs hold only the community id, so they always show the latest numbers after a live refresh.
  const [panel, setPanel] = useState<{ kind: "requests" | "members" | "edit" | "delete" | "leave"; id: string } | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  // New requests, answers, removals and edits arrive live: re-read the page data when one does.
  useCommunityLive(() => router.refresh());

  const term = query.trim().toLowerCase();
  const shown = useMemo(
    () => (term ? communities.filter((c) => [c.name, c.clubName, c.city, c.focus ?? ""].some((v) => v.toLowerCase().includes(term))) : communities),
    [communities, term],
  );
  const mineIds = new Set(mine.map((c) => c.id));
  const discover = shown.filter((c) => !mineIds.has(c.id));
  const ownsOne = mine.some((c) => c.myStatus === "OWNER");
  const open = panel ? mine.find((c) => c.id === panel.id) : undefined;
  const closePanel = () => {
    setPanel(null);
    setPanelError(null);
  };

  function confirmLeaveOrDelete(kind: "leave" | "delete", id: string) {
    setPanelError(null);
    startTransition(async () => {
      const res = await (kind === "leave" ? leaveCommunityAction(id) : deleteCommunityAction(id));
      if (!res.success) {
        setPanelError(res.error ?? "Something went wrong. Try again.");
        return;
      }
      closePanel();
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {error ? (
        <p role="alert" className="rounded-lg bg-[#FDECEC] px-4 py-3 text-[14px] text-[#B4141A]">
          {error}
        </p>
      ) : null}

      {mine.length > 0 ? (
        <section aria-labelledby="mine-title">
          <h2 id="mine-title" className="mb-3 text-[16px] font-semibold">
            Your communities
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {mine.map((c) => (
              <li key={c.id} className="rounded-xl border border-[var(--rd-line)] bg-white p-5">
                <CardBody community={c} />
                <div className="mt-4 flex flex-wrap gap-2">
                  {c.channelId ? (
                    <Link href={`/chat?c=${c.channelId}`} className={`${primary} inline-flex items-center gap-2 leading-10`}>
                      <LuMessageCircle className="h-4 w-4" aria-hidden /> Open group chat
                    </Link>
                  ) : null}
                  {c.myStatus === "OWNER" ? (
                    <>
                      <button type="button" onClick={() => setPanel({ kind: "requests", id: c.id })} className={secondary}>
                        Join requests{c.pendingRequests > 0 ? ` (${c.pendingRequests})` : ""}
                      </button>
                      <button type="button" onClick={() => setPanel({ kind: "members", id: c.id })} className={secondary}>
                        Members
                      </button>
                      <button type="button" onClick={() => setPanel({ kind: "edit", id: c.id })} className={secondary}>
                        Edit
                      </button>
                      <button type="button" onClick={() => setPanel({ kind: "delete", id: c.id })} className={`${secondary} text-[#B4141A]`}>
                        Delete
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setPanel({ kind: "leave", id: c.id })} className={secondary}>
                      Leave
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isCaptain && !ownsOne ? <CreateForm /> : null}

      <section aria-labelledby="discover-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="discover-title" className="text-[16px] font-semibold">
            Discover communities
          </h2>
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search communities</span>
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, club or city" maxLength={60} className={`${field} pl-9`} />
          </label>
        </div>
        {discover.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--rd-line)] bg-white px-4 py-8 text-center text-[14px] text-[var(--rd-mute)]">
            {term ? "No communities match your search." : "No other communities yet. Clubs can start one from their account."}
          </p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {discover.map((c) => (
              <li key={c.id} className="rounded-xl border border-[var(--rd-line)] bg-white p-5">
                <CardBody community={c} />
                <div className="mt-4 flex items-center gap-3">
                  <JoinStatus community={c} onRequest={() => setJoining(c)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {joining ? <JoinDialog community={joining} onClose={() => setJoining(null)} /> : null}
      {open && panel?.kind === "requests" ? <RequestsDialog community={open} onClose={closePanel} /> : null}
      {open && panel?.kind === "members" ? <MembersDialog community={open} onClose={closePanel} /> : null}
      {open && panel?.kind === "edit" ? <EditDialog community={open} onClose={closePanel} /> : null}
      {open && (panel?.kind === "delete" || panel?.kind === "leave") ? (
        <ConfirmDialog
          danger
          title={panel.kind === "delete" ? "Delete this community?" : "Leave this community?"}
          message={
            panelError ??
            (panel.kind === "delete"
              ? `"${open.name}", its group chat and every message will be removed for everyone. This cannot be undone.`
              : `You will lose access to the group chat for "${open.name}". You can ask to join again later.`)
          }
          confirmLabel={busy ? "Please wait..." : panel.kind === "delete" ? "Delete community" : "Leave"}
          onCancel={closePanel}
          onConfirm={() => confirmLeaveOrDelete(panel.kind as "leave" | "delete", open.id)}
        />
      ) : null}
    </div>
  );
}

function CardBody({ community: c }: { community: ApiCommunity }) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[16px] font-semibold">{c.name}</h3>
          <p className="truncate text-[13px] text-[var(--rd-mute)]">{c.clubName}</p>
        </div>
        {c.myStatus === "OWNER" ? <Chip tone="ink">Owner</Chip> : c.myStatus === "MEMBER" ? <Chip tone="ink">Member</Chip> : null}
      </div>
      <p className="mt-2 line-clamp-3 text-[14px] leading-6 text-[var(--rd-text)]">{c.description}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--rd-mute)]">
        <span className="inline-flex items-center gap-1">
          <LuMapPin className="h-3.5 w-3.5" aria-hidden /> {c.city}
        </span>
        <span className="inline-flex items-center gap-1">
          <LuUsers className="h-3.5 w-3.5" aria-hidden /> {c.memberCount} {c.memberCount === 1 ? "member" : "members"}
        </span>
        {c.focus ? <span>{c.focus}</span> : null}
      </p>
    </>
  );
}

function Chip({ tone, children }: { tone: "ink" | "warn" | "bad" | "good"; children: React.ReactNode }) {
  const cls = { ink: "bg-[var(--rd-soft)] text-[var(--rd-ink)]", warn: "bg-[#FFF7E0] text-[#7A5B00]", bad: "bg-[#FDECEC] text-[#B4141A]", good: "bg-[#ECFDF3] text-[#05603A]" }[tone];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${cls}`}>{children}</span>;
}

function JoinStatus({ community: c, onRequest }: { community: ApiCommunity; onRequest: () => void }) {
  if (c.myStatus === "PENDING") return <Chip tone="warn">Pending</Chip>;
  if (c.myStatus === "REJECTED")
    return (
      <>
        <Chip tone="bad">Rejected</Chip>
        <button type="button" onClick={onRequest} className={secondary}>
          Ask again
        </button>
      </>
    );
  return (
    <button type="button" onClick={onRequest} className={primary}>
      Request to Join
    </button>
  );
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[10vh]" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function JoinDialog({ community, onClose }: { community: ApiCommunity; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await requestToJoinAction(community.id, note);
      if (!res.success) return setError(res.error ?? "Could not send your request.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal title={`Join ${community.name}`} subtitle="The club will review your request. You can add a short note." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-[13px] font-medium text-[var(--rd-text)]">
          Note (optional)
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} rows={3} placeholder="Tell them a little about yourself" className="mt-1 w-full resize-none rounded-lg border border-[var(--rd-line)] px-3 py-2 text-[14px] text-[var(--rd-ink)] outline-none focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15" />
          <span className="block text-right text-[12px] font-normal text-[var(--rd-mute)]">{note.length}/200</span>
        </label>
        {error ? (
          <p role="alert" className="rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Sending..." : "Send request"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RequestsDialog({ community, onClose }: { community: ApiMyCommunity; onClose: () => void }) {
  const router = useRouter();
  const [requests, setRequests] = useState<ApiJoinRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadJoinRequestsAction(community.id).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setRequests(res.data.requests);
      else setError(res.error ?? "Could not load the requests.");
    });
    return () => {
      cancelled = true;
    };
  }, [community.id, community.pendingRequests]);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    setError(null);
    const res = await decideJoinRequestAction(id, approve);
    setBusyId(null);
    if (!res.success) return setError(res.error ?? "Could not answer the request.");
    setRequests((l) => (l ? l.filter((r) => r.id !== id) : l));
    router.refresh();
  }

  return (
    <Modal title="Join requests" subtitle={community.name} onClose={onClose}>
      {error ? (
        <p role="alert" className="mb-2 rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A]">
          {error}
        </p>
      ) : null}
      {requests === null && !error ? <p className="py-4 text-center text-[13px] text-[var(--rd-mute)]">Loading...</p> : null}
      {requests && requests.length === 0 ? <p className="py-4 text-center text-[13px] text-[var(--rd-mute)]">No requests waiting.</p> : null}
      <ul className="max-h-[55vh] divide-y divide-[var(--rd-line)] overflow-y-auto">
        {(requests ?? []).map((r) => (
          <li key={r.id} className="py-3">
            <div className="flex items-center gap-3">
              <Avatar name={r.person.name} src={r.person.avatarUrl} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[13px] font-semibold text-white" />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{r.person.name}</p>
                {r.person.role ? <p className="text-[12px] capitalize text-[var(--rd-mute)]">{r.person.role.replace(/_/g, " ").toLowerCase()}</p> : null}
              </div>
            </div>
            {r.note ? <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[var(--rd-text)]">{r.note}</p> : null}
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busyId === r.id} onClick={() => void decide(r.id, true)} className={primary}>
                Approve
              </button>
              <button type="button" disabled={busyId === r.id} onClick={() => void decide(r.id, false)} className={secondary}>
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function MembersDialog({ community, onClose }: { community: ApiMyCommunity; onClose: () => void }) {
  const router = useRouter();
  const [members, setMembers] = useState<ApiCommunityMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ApiCommunityMember | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadMembersAction(community.id).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) {
        setMembers(res.data.members);
        setError(null);
      } else setError(res.error ?? "Could not load the members.");
    });
    return () => {
      cancelled = true;
    };
  }, [community.id, community.memberCount]);

  async function remove(person: ApiCommunityMember) {
    setRemoving(null);
    setBusyId(person.id);
    setError(null);
    const res = await removeMemberAction(community.id, person.id);
    setBusyId(null);
    if (!res.success) return setError(res.error ?? "Could not remove this person.");
    setMembers((l) => (l ? l.filter((m) => m.id !== person.id) : l));
    router.refresh();
  }

  return (
    <Modal title="Members" subtitle={`${community.name} · ${community.memberCount} ${community.memberCount === 1 ? "member" : "members"}`} onClose={onClose}>
      {error ? (
        <p role="alert" className="mb-2 rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A]">
          {error}
        </p>
      ) : null}
      {members === null && !error ? <p className="py-4 text-center text-[13px] text-[var(--rd-mute)]">Loading...</p> : null}
      <ul className="max-h-[55vh] divide-y divide-[var(--rd-line)] overflow-y-auto">
        {(members ?? []).map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={m.name} src={m.avatarUrl} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[13px] font-semibold text-white" />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{m.name}</p>
                <p className="text-[12px] capitalize text-[var(--rd-mute)]">{m.isOwner ? "Owner" : (m.role ?? "member").replace(/_/g, " ").toLowerCase()}</p>
              </div>
            </div>
            {m.isOwner ? null : (
              <button type="button" disabled={busyId === m.id} onClick={() => setRemoving(m)} className={`${secondary} shrink-0 text-[#B4141A]`}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {removing ? (
        <ConfirmDialog
          danger
          title={`Remove ${removing.name}?`}
          message="They will lose access to the group chat. They can ask to join again later."
          confirmLabel="Remove"
          onCancel={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        />
      ) : null}
    </Modal>
  );
}

function EditDialog({ community, onClose }: { community: ApiMyCommunity; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: community.name, description: community.description, city: community.city, focus: community.focus ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateCommunityAction(community.id, { name: form.name.trim(), description: form.description.trim(), city: form.city.trim(), focus: form.focus.trim() });
      if (!res.success) return setError(res.error ?? "Could not save your changes.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal title="Edit community" subtitle="The group chat name changes with it." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-[13px] font-medium text-[var(--rd-text)]">
          Community name
          <input value={form.name} onChange={set("name")} required minLength={3} maxLength={80} className={`${field} mt-1`} />
        </label>
        <label className="block text-[13px] font-medium text-[var(--rd-text)]">
          City
          <input value={form.city} onChange={set("city")} required minLength={2} maxLength={64} className={`${field} mt-1`} />
        </label>
        <label className="block text-[13px] font-medium text-[var(--rd-text)]">
          Focus (optional)
          <input value={form.focus} onChange={set("focus")} maxLength={64} className={`${field} mt-1`} />
        </label>
        <label className="block text-[13px] font-medium text-[var(--rd-text)]">
          Description
          <textarea value={form.description} onChange={set("description")} required minLength={10} maxLength={500} rows={4} className="mt-1 w-full resize-none rounded-lg border border-[var(--rd-line)] px-3 py-2 text-[14px] text-[var(--rd-ink)] outline-none focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15" />
        </label>
        {error ? (
          <p role="alert" className="rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CreateForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", description: "", city: "", focus: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createCommunityAction({ name: form.name.trim(), description: form.description.trim(), city: form.city.trim(), focus: form.focus.trim() || undefined });
      if (!res.success) return setError(res.error ?? "Could not create the community.");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="create-title" className="rounded-xl border border-[var(--rd-line)] bg-white p-5">
      <h2 id="create-title" className="text-[16px] font-semibold">
        Start your club community
      </h2>
      <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">The runners you have added to your club join automatically and share a group chat. Others can ask to join.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="text-[13px] font-medium text-[var(--rd-text)]">
          Community name
          <input value={form.name} onChange={set("name")} required minLength={3} maxLength={80} className={`${field} mt-1`} />
        </label>
        <label className="text-[13px] font-medium text-[var(--rd-text)]">
          City
          <input value={form.city} onChange={set("city")} required minLength={2} maxLength={64} className={`${field} mt-1`} />
        </label>
        <label className="text-[13px] font-medium text-[var(--rd-text)] md:col-span-2">
          Focus (optional)
          <input value={form.focus} onChange={set("focus")} maxLength={64} placeholder="e.g. Marathon training, weekend long runs" className={`${field} mt-1`} />
        </label>
        <label className="text-[13px] font-medium text-[var(--rd-text)] md:col-span-2">
          Description
          <textarea value={form.description} onChange={set("description")} required minLength={10} maxLength={500} rows={3} className="mt-1 w-full resize-none rounded-lg border border-[var(--rd-line)] px-3 py-2 text-[14px] text-[var(--rd-ink)] outline-none focus:border-[var(--rd-accent)] focus:ring-2 focus:ring-[var(--rd-accent)]/15" />
        </label>
        {error ? (
          <p role="alert" className="rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A] md:col-span-2">
            {error}
          </p>
        ) : null}
        <div className="md:col-span-2">
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Creating..." : "Create community"}
          </button>
        </div>
      </form>
    </section>
  );
}
