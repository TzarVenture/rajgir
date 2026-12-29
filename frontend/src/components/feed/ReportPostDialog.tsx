"use client";

import { useState } from "react";
import type { ActionResult } from "@/app/actions/dashboard";
import { reportPostAction } from "@/app/actions/feed";
import { Alert, Field, Modal, primary, secondary, textarea } from "@/components/community/ui";
import type { ApiFeedReportReason } from "@/lib/api";

export const REPORT_REASON_LABELS: Record<ApiFeedReportReason, string> = {
  spam: "Spam or advertising",
  harassment: "Harassment or hate",
  misleading: "False or misleading",
  inappropriate: "Inappropriate content",
  other: "Something else",
};

interface FormProps {
  /** What is being reported, as written in the dialog: "post", "status". */
  noun: string;
  send: (reason: ApiFeedReportReason, details?: string) => Promise<ActionResult<{ reported: boolean }>>;
  onClose: () => void;
  onReported: () => void;
}

export default function ReportPostDialog({ postId, ...rest }: { postId: string; onClose: () => void; onReported: () => void }) {
  return <ReportDialog noun="post" send={(reason, details) => reportPostAction(postId, reason, details)} {...rest} />;
}

export function ReportDialog({ noun, send, onClose, onReported }: FormProps) {
  const [reason, setReason] = useState<ApiFeedReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    const res = await send(reason, details.trim() || undefined);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Your report could not be sent.");
    onReported();
  }

  return (
    <Modal
      title={`Report ${noun}`}
      subtitle={`The ${noun} is hidden from you while our team reviews it.`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primary} disabled={!reason || busy} onClick={() => void submit()}>
            {busy ? "Sending" : "Send report"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-1">
          <legend className="mb-1 text-[13px] font-medium text-[var(--rd-text)]">Why are you reporting it?</legend>
          {(Object.keys(REPORT_REASON_LABELS) as ApiFeedReportReason[]).map((value) => (
            <label key={value} className="flex min-h-10 cursor-pointer items-center gap-3 text-[14px] text-[var(--rd-ink)]">
              <input type="radio" name="reason" checked={reason === value} onChange={() => setReason(value)} className="h-4 w-4 accent-[var(--rd-accent)]" />
              {REPORT_REASON_LABELS[value]}
            </label>
          ))}
        </fieldset>
        <Field label="Details (optional)" count={details.length} max={500}>
          <textarea className={textarea} rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        {error ? <Alert tone="bad">{error}</Alert> : null}
      </div>
    </Modal>
  );
}
