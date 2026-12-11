"use client";

import { useEffect, useState } from "react";
import { LuX } from "react-icons/lu";
import { Avatar } from "@/components/profile/Avatar";
import { chatApi } from "@/lib/chat/client";
import type { ChatBlocked } from "@/lib/chat/types";

/** People I have blocked, each with an Unblock button. */
export default function BlockedDialog({ onClose }: { onClose: () => void }) {
  const [people, setPeople] = useState<ChatBlocked[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    chatApi
      .blocked()
      .then(setPeople)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function unblock(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await chatApi.unblock(id);
      setPeople((l) => (l ? l.filter((p) => p.id !== id) : l));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="blocked-title" className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="blocked-title" className="text-[16px] font-semibold text-[var(--rd-ink)]">
              Blocked people
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">Blocked people cannot message you. Unblock to allow chatting again.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {error ? (
          <p role="alert" className="mb-2 rounded-md bg-[#FDECEC] px-3 py-1.5 text-[13px] text-[#B4141A]">
            {error}
          </p>
        ) : null}
        {people === null && !error ? <p className="py-4 text-center text-[13px] text-[var(--rd-mute)]">Loading...</p> : null}
        {people && people.length === 0 ? <p className="py-4 text-center text-[13px] text-[var(--rd-mute)]">You have not blocked anyone.</p> : null}
        <ul className="max-h-[50vh] overflow-y-auto">
          {(people ?? []).map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Avatar name={p.name} src={p.avatarUrl} letters={1} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[13px] font-semibold uppercase text-white" />
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--rd-ink)]">{p.name}</span>
              <button type="button" disabled={busyId === p.id} onClick={() => void unblock(p.id)} className="h-10 cursor-pointer rounded-lg border border-[var(--rd-line)] px-3 text-[14px] font-medium text-[var(--rd-ink)] hover:bg-[var(--rd-soft)] disabled:opacity-50">
                Unblock
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
