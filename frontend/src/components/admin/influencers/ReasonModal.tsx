"use client";

import { useState } from "react";
import { FormActions } from "@/components/admin/shared";
import { Field, Modal, Textarea } from "@/components/ui";

/** Asks for the reason of a decision. The influencer reads it, so it is required. */
export function ReasonModal({ title, submitLabel, onClose, onSubmit }: { title: string; submitLabel: string; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal open onClose={onClose} title={title}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) onSubmit(reason.trim());
        }}
      >
        <Field label="Reason" htmlFor="influencer-reason" required hint="The influencer will see this.">
          <Textarea id="influencer-reason" rows={3} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <FormActions onCancel={onClose} submitLabel={submitLabel} pending={false} disabled={!reason.trim()} />
      </form>
    </Modal>
  );
}
