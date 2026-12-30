"use client";

import { useState } from "react";
import { adminCreateInfluencerAction } from "@/app/actions/adminOps";
import { FormActions, useAdminAction } from "@/components/admin/shared";
import { AboutFields, OfferField } from "@/components/influencer/ProfileFields";
import { SocialAccountFields } from "@/components/influencer/SocialAccountFields";
import { Field, Modal, Notice, TextInput } from "@/components/ui";
import { EMPTY_PROFILE, emptySocial, socialInput } from "@/lib/influencers";

const FIELDS = [
  { key: "firstName", label: "First name", type: "text", max: 64 },
  { key: "lastName", label: "Last name", type: "text", max: 64 },
  { key: "email", label: "Email", type: "email", max: 128 },
  { key: "mobile", label: "Mobile", type: "tel", max: 20 },
] as const;

/** Creates a login and an approved influencer profile. More social accounts can be added on the influencer's page. */
export function AddInfluencerModal({ onClose }: { onClose: () => void }) {
  const { pending, run } = useAdminAction();
  const [account, setAccount] = useState({ firstName: "", lastName: "", email: "", mobile: "", password: "" });
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [social, setSocial] = useState(emptySocial());
  const [error, setError] = useState("");

  function save(e: React.FormEvent) {
    e.preventDefault();
    const input = socialInput(social, { staff: true });
    if (input.ok === false) return setError(input.error);
    setError("");
    run(async () => {
      const res = await adminCreateInfluencerAction({ account, registration: { ...profile, socialAccounts: [{ ...input.value, isPrimary: true }] } });
      // The dialog covers the page's own message, so the error is shown inside it as well.
      if (!res.success) setError(res.error ?? "Could not add the influencer.");
      return res;
    }, `${account.firstName} ${account.lastName} added.`, onClose);
  }

  return (
    <Modal open onClose={onClose} title="Add influencer" size="lg">
      <form onSubmit={save} className="space-y-5">
        <p className="text-sm text-charcoal-600">This creates a login. The influencer is approved right away.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`add-${f.key}`} required>
              <TextInput id={`add-${f.key}`} type={f.type} required maxLength={f.max} autoComplete="off" value={account[f.key]} onChange={(e) => setAccount({ ...account, [f.key]: e.target.value })} />
            </Field>
          ))}
          <Field label="First password" htmlFor="add-password" required hint="At least 8 characters. Give it to the influencer.">
            <TextInput id="add-password" type="text" required minLength={8} maxLength={72} autoComplete="off" value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} />
          </Field>
        </div>
        <AboutFields id="add" value={profile} onChange={setProfile} />
        <OfferField id="add" value={profile} onChange={setProfile} />
        <h3 className="text-sm font-bold text-charcoal-900">Main social account</h3>
        <SocialAccountFields id="add-social" value={social} onChange={setSocial} youtubeAuto={false} staff />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <FormActions onCancel={onClose} submitLabel="Add influencer" pending={pending} />
      </form>
    </Modal>
  );
}
