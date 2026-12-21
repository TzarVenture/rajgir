"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuRefreshCw } from "react-icons/lu";
import { reappealVolunteerApplication } from "@/app/actions/dashboard";
import { Button, Notice, Textarea } from "@/components/ui";

const MIN = 10;
const MAX = 500;

/**
 * Lets a rejected volunteer ask the organisers to reconsider, with a reason. The re-appeal goes to the
 * admin Appeals section (Volunteer re-appeals). Shows the reason the organisers gave, when there is one.
 */
export function VolunteerReappealButton({ className, rejectionNote }: { className?: string; rejectionNote?: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = () => {
    setError("");
    const text = reason.trim();
    if (text.length < MIN) return setError(`Tell the organisers why in at least ${MIN} characters.`);
    startTransition(async () => {
      const res = await reappealVolunteerApplication(text);
      if (!res.success) {
        setError(res.error ?? "Could not submit your re-appeal. Please try again.");
        return;
      }
      setDone(true);
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <div className={className}>
      {rejectionNote ? (
        <p className="mb-2 text-sm text-charcoal-700">
          <span className="font-semibold">Reason given:</span> {rejectionNote}
        </p>
      ) : null}
      {done ? (
        <Notice tone="success">Re-appeal sent. The organisers will review your application again.</Notice>
      ) : open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-2"
        >
          <label htmlFor="vol-reappeal-reason" className="block text-sm font-semibold text-charcoal-900">
            Why should the organisers reconsider?
          </label>
          <Textarea
            id="vol-reappeal-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, MAX))}
            maxLength={MAX}
            rows={3}
            placeholder="For example: I can now attend both race days, or I have first-aid training."
          />
          <p className="text-right text-xs text-charcoal-400">
            {reason.length}/{MAX}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="primary" icon={LuRefreshCw} disabled={pending}>
              {pending ? "Sending..." : "Send re-appeal"}
            </Button>
            <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" size="sm" variant="primary" icon={LuRefreshCw} onClick={() => setOpen(true)}>
          Re-appeal application
        </Button>
      )}
      {error ? (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}
