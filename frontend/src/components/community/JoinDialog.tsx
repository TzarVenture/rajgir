"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestToJoinAction } from "@/app/actions/community";
import type { ApiCommunity } from "@/lib/api";
import { Alert, Field, Modal, primary, secondary, textarea } from "@/components/community/ui";

/** Ask to join a public community, with an optional note for the owner and admins. */
export default function JoinDialog({ community, onClose }: { community: Pick<ApiCommunity, "id" | "name">; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await requestToJoinAction(community.id, note);
      if (!res.success) return setError(res.error ?? "Could not send your request.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal
      title={`Join ${community.name}`}
      subtitle="The owner or an admin reviews each request."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondary}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => submit()} className={primary}>
            {busy ? "Sending..." : "Send request"}
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Note (optional)" count={note.length} max={200}>
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} rows={3} placeholder="Tell them a little about yourself" className={textarea} />
        </Field>
        {error ? <Alert tone="bad">{error}</Alert> : null}
      </form>
    </Modal>
  );
}
