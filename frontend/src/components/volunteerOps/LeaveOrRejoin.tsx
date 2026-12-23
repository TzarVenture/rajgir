"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuLogOut, LuRotateCcw } from "react-icons/lu";
import { rejoinVolunteeringAction, withdrawVolunteeringAction } from "@/app/actions/volunteerOps";
import { Button, Field, Modal, Notice, Textarea } from "@/components/ui";

/** Withdraw from volunteering (upcoming shifts are released, the desk is told) or, after withdrawing, ask to rejoin. */
export function LeaveOrRejoin({ status }: { status: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "withdrawn") {
    return (
      <div className="space-y-2">
        {error ? (
          <Notice tone="error" title="Not sent">
            {error}
          </Notice>
        ) : null}
        <Button
          type="button"
          icon={LuRotateCcw}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            const res = await rejoinVolunteeringAction();
            setBusy(false);
            if (!res.success) return setError(res.error ?? "Could not send your request.");
            router.refresh();
          }}
        >
          Ask to volunteer again
        </Button>
      </div>
    );
  }
  if (status !== "pending" && status !== "approved") return null;

  return (
    <>
      <Button type="button" variant="secondary" icon={LuLogOut} onClick={() => setOpen(true)}>
        Withdraw from volunteering
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Withdraw from volunteering">
        <div className="space-y-3">
          <p className="text-sm text-charcoal-700">
            Your upcoming shifts are released and the volunteer desk is told. Your account stays, and you can ask to volunteer again later.
          </p>
          <Field htmlFor="withdraw-reason" label="Why are you leaving?" required>
            <Textarea id="withdraw-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error ? (
            <Notice tone="error" title="Not withdrawn">
              {error}
            </Notice>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Stay
            </Button>
            <Button
              type="button"
              loading={busy}
              disabled={busy || reason.trim().length < 3}
              onClick={async () => {
                setBusy(true);
                setError(null);
                const res = await withdrawVolunteeringAction(reason);
                setBusy(false);
                if (!res.success) return setError(res.error ?? "Could not withdraw.");
                setOpen(false);
                router.refresh();
              }}
            >
              Withdraw
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
