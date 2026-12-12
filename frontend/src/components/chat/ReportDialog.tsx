"use client";

import { useState } from "react";
import { LuX } from "react-icons/lu";
import { chatApi } from "@/lib/chat/client";
import { REPORT_REASONS } from "@/lib/chat/types";

/** Report the person you are chatting with. The latest messages are saved for the moderators automatically. */
export default function ReportDialog({ channelId, personName, reportedUserId, onClose }: { channelId: string; personName: string; reportedUserId?: string; onClose: () => void }) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await chatApi.report(channelId, reason, description.trim() || undefined, reportedUserId);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="report-title" className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="report-title" className="text-[16px] font-semibold text-[var(--rd-ink)]">
              Report {personName}
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--rd-text)]">Our team reviews the latest messages of this chat. The person is not told who reported them.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--rd-text)] hover:bg-[var(--rd-soft)]">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {done ? (
          <>
            <p role="status" className="rounded-lg bg-[#ECFDF3] px-3 py-2 text-[14px] text-[#05603A]">
              Thank you. We will review this report.
            </p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-lg bg-[var(--rd-ink)] px-4 text-[14px] font-medium text-white hover:bg-black">
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-[13px] font-medium text-[var(--rd-text)]">Reason</legend>
              {REPORT_REASONS.map((r) => (
                <label key={r} className="flex cursor-pointer items-center gap-2 text-[14px] text-[var(--rd-ink)]">
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-[#E31B23]" />
                  {r}
                </label>
              ))}
            </fieldset>
            <label className="mt-3 block">
              <span className="mb-1 block text-[13px] font-medium text-[var(--rd-text)]">Details (optional)</span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
                rows={3}
                className="w-full resize-none rounded-lg border border-[var(--rd-line)] px-3 py-2 text-[16px] text-[var(--rd-ink)] outline-none focus:border-[#E31B23] focus:ring-2 focus:ring-[#E31B23]/15 sm:text-[14px]"
              />
            </label>
            {error ? (
              <p role="alert" className="mt-2 text-[13px] text-[#B4141A]">
                {error}
              </p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-lg border border-[var(--rd-line)] px-4 text-[14px] font-medium text-[var(--rd-text)] hover:bg-[var(--rd-soft)]">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="h-10 cursor-pointer rounded-lg bg-[#E31B23] px-4 text-[14px] font-medium text-white hover:bg-[#C8141C] disabled:opacity-60">
                {busy ? "Sending..." : "Send report"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
