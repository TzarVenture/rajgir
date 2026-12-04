"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuRefreshCw } from "react-icons/lu";
import { reappealVolunteerApplication } from "@/app/actions/dashboard";
import { Button, Notice } from "@/components/ui";

/** Lets a rejected volunteer submit a re-appeal so organizers can review their application again. */
export function VolunteerReappealButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = () => {
    setError("");
    startTransition(async () => {
      const res = await reappealVolunteerApplication();
      if (!res.success) {
        setError(res.error ?? "Could not submit your re-appeal. Please try again.");
        return;
      }
      setDone(true);
      router.refresh();
    });
  };

  return (
    <div className={className}>
      <Button type="button" size="sm" variant="primary" icon={LuRefreshCw} disabled={pending || done} onClick={submit}>
        {done ? "Re-appeal submitted" : pending ? "Submitting..." : "Re-appeal Application"}
      </Button>
      {error ? (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}
