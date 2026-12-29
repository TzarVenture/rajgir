"use client";

/* eslint-disable @next/next/no-img-element -- small previews from short-lived signed links */

import { useCallback, useEffect, useState } from "react";
import { LuEye, LuPencil, LuTrash2, LuVideo } from "react-icons/lu";
import { deleteStatusAction, loadViewersAction, updateStatusAction } from "@/app/actions/statuses";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { Alert, Field, Modal, primary, secondary, textarea } from "@/components/community/ui";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiStatus, ApiStatusViewers } from "@/lib/api";
import { plural, timeAgo } from "@/lib/feed/format";
import { MAX_STATUS_LENGTH, STATUS_COLOURS, timeLeft } from "@/lib/status/status";
import ColourPicker from "./ColourPicker";

interface Props {
  statuses: ApiStatus[];
  now: number;
  onOpen: (id: string) => void;
  onChanged: (status: ApiStatus) => void;
  onDeleted: (id: string) => void;
}

const icon = "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--rd-text)] hover:bg-[var(--rd-soft)] disabled:cursor-not-allowed disabled:opacity-50";

/** My statuses that are showing now, newest first: open, see who has seen them, edit, delete. */
export default function MyStatuses({ statuses, now, onOpen, onChanged, onDeleted }: Props) {
  const [dialog, setDialog] = useState<{ kind: "viewers" | "edit" | "delete"; status: ApiStatus } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = useCallback(() => setDialog(null), []);

  async function remove(id: string) {
    setDialog(null);
    setError(null);
    setDeleting(id);
    const res = await deleteStatusAction(id).catch(() => null);
    setDeleting(null);
    if (!res?.success) return setError(res?.error ?? "Your status could not be deleted. Please try again.");
    onDeleted(id);
  }

  return (
    <section aria-labelledby="status-mine" className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-5">
      <h2 id="status-mine" className="mb-2 text-[16px] font-semibold text-[var(--rd-ink)]">
        My statuses
      </h2>
      {error ? <Alert tone="bad">{error}</Alert> : null}
      {statuses.length === 0 ? <p className="py-2 text-[14px] text-[var(--rd-mute)]">You have nothing showing right now.</p> : null}
      <ul className="divide-y divide-[var(--rd-line)]">
        {[...statuses].reverse().map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2.5">
            <button type="button" onClick={() => onOpen(s.id)} aria-label="Open this status" className="relative flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg text-white" style={{ background: s.kind === "TEXT" ? STATUS_COLOURS[s.background].css : "#101014" }}>
              {s.kind === "IMAGE" && s.mediaUrl ? <img src={s.mediaUrl} alt="" className="h-full w-full object-cover" /> : s.kind === "VIDEO" ? <LuVideo className="h-6 w-6" aria-hidden /> : <span className="text-[16px] font-semibold">Aa</span>}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-[var(--rd-ink)]">{s.body || (s.kind === "VIDEO" ? "Video" : "Photo")}</p>
              <p className="text-[12px] text-[var(--rd-mute)]" suppressHydrationWarning>
                {timeLeft(s.expiresAt, now)}
                {s.editedAt ? " · Edited" : ""}
              </p>
              <button type="button" onClick={() => setDialog({ kind: "viewers", status: s })} className="flex min-h-8 cursor-pointer items-center gap-1 text-[13px] font-medium text-[var(--rd-text)] hover:underline">
                <LuEye className="h-4 w-4" aria-hidden /> Seen by {s.viewCount ?? 0}
              </button>
            </div>
            <button type="button" className={icon} disabled={deleting === s.id} onClick={() => setDialog({ kind: "edit", status: s })} aria-label="Edit this status">
              <LuPencil className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" className={`${icon} !text-[#B4141A]`} disabled={deleting === s.id} onClick={() => setDialog({ kind: "delete", status: s })} aria-label="Delete this status">
              <LuTrash2 className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      {dialog?.kind === "viewers" ? <Viewers status={dialog.status} onClose={close} /> : null}
      {dialog?.kind === "edit" ? (
        <EditStatus
          status={dialog.status}
          onClose={close}
          onSaved={(status) => {
            close();
            onChanged(status);
          }}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ConfirmDialog title="Delete this status?" message="It disappears for everyone right away." confirmLabel="Delete" danger onConfirm={() => void remove(dialog.status.id)} onCancel={close} />
      ) : null}
    </section>
  );
}

function Viewers({ status, onClose }: { status: ApiStatus; onClose: () => void }) {
  const [data, setData] = useState<ApiStatusViewers | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let open = true;
    loadViewersAction(status.id)
      .catch(() => null)
      .then((res) => {
        if (!open) return;
        if (res?.success && res.data) setData(res.data);
        else setError(res?.error ?? "The list could not be loaded. Please try again.");
      });
    return () => {
      open = false;
    };
  }, [status.id]);

  return (
    <Modal title="Seen by" subtitle={data ? plural(data.total, "runner") : undefined} onClose={onClose}>
      {error ? <Alert tone="bad">{error}</Alert> : null}
      {!data && !error ? <p className="py-4 text-center text-[14px] text-[var(--rd-mute)]">Loading</p> : null}
      {data?.viewers.length === 0 ? <p className="py-4 text-center text-[14px] text-[var(--rd-mute)]">Nobody has seen it yet.</p> : null}
      <ul>
        {data?.viewers.map((v) => (
          <li key={v.id} className="flex items-center gap-3 py-2">
            <Avatar name={v.name} src={v.avatarUrl} size="sm" />
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--rd-ink)]">{v.name}</span>
            <span className="text-[12px] text-[var(--rd-mute)]">{timeAgo(v.seenAt)}</span>
          </li>
        ))}
      </ul>
      {data && data.total > data.viewers.length ? <p className="pt-2 text-[13px] text-[var(--rd-mute)]">Showing the latest {data.viewers.length}.</p> : null}
    </Modal>
  );
}

function EditStatus({ status, onClose, onSaved }: { status: ApiStatus; onClose: () => void; onSaved: (status: ApiStatus) => void }) {
  const [body, setBody] = useState(status.body);
  const [colour, setColour] = useState(status.background);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = status.kind === "TEXT";
  const changed = body !== status.body || (text && colour !== status.background);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await updateStatusAction(status.id, body, text ? colour : undefined).catch(() => null);
    setBusy(false);
    if (!res?.success || !res.data) return setError(res?.error ?? "Your change could not be saved. Please try again.");
    onSaved(res.data);
  }

  return (
    <Modal
      title={text ? "Edit status" : "Edit caption"}
      subtitle={text ? "The 24 hours do not start again." : "To change the photo or video, delete this status and share a new one."}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primary} disabled={busy || !changed || (text && !body.trim())} onClick={() => void save()}>
            {busy ? "Saving" : "Save"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={text ? "Text" : "Caption"} count={body.length} max={MAX_STATUS_LENGTH}>
          <textarea className={textarea} rows={4} maxLength={MAX_STATUS_LENGTH} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {text ? <ColourPicker value={colour} onChange={setColour} disabled={busy} /> : null}
        {error ? <Alert tone="bad">{error}</Alert> : null}
      </div>
    </Modal>
  );
}
