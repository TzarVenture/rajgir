"use client";

import { useState } from "react";
import { submitRunnerLateAppeal } from "@/app/actions/registerRunner";
import type { ApiRunnerLateAppeal } from "@/lib/api";
import { Button, Field, Modal, Notice, Textarea } from "@/components/ui";

/** Shared modal for runners to request late entry into a closed race category. */
export function LateAppealModal({
  target,
  onClose,
  onSubmitted,
}: {
  target: { id: string; distance: string; title: string } | null;
  onClose: () => void;
  onSubmitted: (appeal: ApiRunnerLateAppeal) => void;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError("");
    setSubmitting(true);
    try {
      const res = await submitRunnerLateAppeal({ categoryId: target.id, reason });
      if (!res.success || !res.appeal) {
        setError(res.error ?? "Could not submit your appeal. Please try again.");
        return;
      }
      setReason("");
      onSubmitted(res.appeal);
      onClose();
    } catch {
      setError("Network error submitting appeal. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={!!target} onClose={onClose} title={target ? `Request late entry — ${target.distance}` : "Request late entry"}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-charcoal-600">
          Registration for <strong>{target?.distance} ({target?.title})</strong> is currently closed. Explain why you are requesting late entry—if an organizer approves, you will get a personal 48-hour window to register.
        </p>

        {error ? <Notice tone="error">{error}</Notice> : null}

        <Field htmlFor="late-appeal-reason" label="Reason for late registration" required hint="Minimum 5 characters, maximum 500.">
          <Textarea
            id="late-appeal-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Missed the deadline due to travel or medical clearance delay..."
            minLength={5}
            maxLength={500}
            required
            disabled={submitting}
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting} disabled={submitting || reason.trim().length < 5}>
            Submit Appeal
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Helper to find an active/latest appeal for a given categoryId. */
export function appealForCategory(appeals: ApiRunnerLateAppeal[], categoryId: string): ApiRunnerLateAppeal | undefined {
  return appeals.find((a) => a.categoryId === categoryId);
}

/** True when the runner holds an approved, unexpired late-entry pass for this category. */
export function isLateAppealApproved(appeal?: ApiRunnerLateAppeal): boolean {
  if (!appeal || appeal.status !== "APPROVED" || !appeal.expiresAt) return false;
  return new Date(appeal.expiresAt).getTime() > Date.now();
}

/**
 * What to say about an earlier appeal for this race (runners may always appeal again once the last
 * one was declined, has expired, or its pass was used for an entry that was later revoked).
 */
export function previousAppealNote(appeal?: ApiRunnerLateAppeal): { text: string; declined: boolean } | null {
  if (!appeal || appeal.status === "PENDING") return null;
  if (appeal.status === "REJECTED") return { text: "Previous appeal declined", declined: true };
  if (appeal.status === "USED") return { text: "Your earlier late-entry pass has been used", declined: false };
  if (appeal.status === "APPROVED" && !isLateAppealApproved(appeal)) return { text: "Your earlier approval has expired", declined: false };
  return null;
}

/** Button label: "Re-appeal" once there is an earlier appeal for this race. */
export function appealButtonLabel(appeal?: ApiRunnerLateAppeal): string {
  return previousAppealNote(appeal) ? "Re-appeal" : "Request Late Entry";
}
