"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuExternalLink, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { createSponsorDeliverableAction, deleteSponsorDeliverableAction, sponsorUpdateDeliverableAction, updateSponsorDeliverableAction } from "@/app/actions/sponsorDeals";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiSponsorDeliverable, ApiSponsorDeliverableOwner, ApiSponsorDeliverableStatus } from "@/lib/api";
import { DELIVERABLE_STATUS, day } from "./labels";

type Draft = { id?: string; version?: string; title: string; details: string; owner: ApiSponsorDeliverableOwner; dueDate: string; status: ApiSponsorDeliverableStatus; proofUrl: string };
const EMPTY: Draft = { title: "", details: "", owner: "ORGANISER", dueDate: "", status: "TODO", proofUrl: "" };
const STATUSES: ApiSponsorDeliverableStatus[] = ["TODO", "IN_PROGRESS", "DONE"];

/**
 * What was promised, item by item. Staff add, edit and remove items (accepted terms add one per line automatically);
 * a sponsor updates the items they have to deliver themselves (status and a proof link).
 */
export function Checklist({ items, viewer, sponsorId }: { items: ApiSponsorDeliverable[]; viewer: "sponsor" | "staff"; sponsorId?: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [proof, setProof] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const done = items.filter((i) => i.status === "DONE").length;

  const finish = (ok: boolean, error: string | undefined, text: string) => {
    setNotice(ok ? { tone: "success", text } : { tone: "error", text: error ?? "Please reload and try again." });
    router.refresh();
  };

  const save = async () => {
    if (!draft || !sponsorId) return;
    if (!draft.title.trim()) return setNotice({ tone: "error", text: "Give the item a title." });
    setBusy(true);
    const payload = {
      title: draft.title.trim(),
      details: draft.details,
      owner: draft.owner,
      dueDate: draft.dueDate,
      status: draft.status,
      proofUrl: draft.proofUrl.trim(),
    };
    const res = draft.id ? await updateSponsorDeliverableAction(draft.id, { ...payload, version: draft.version }) : await createSponsorDeliverableAction(sponsorId, payload);
    setBusy(false);
    setDraft(null);
    finish(res.success, res.error, draft.id ? "Item saved. The sponsor has been told about status changes." : "Item added. The sponsor has been told.");
  };

  const remove = async (i: ApiSponsorDeliverable) => {
    if (!window.confirm(`Remove "${i.title}" from the checklist? The sponsor will be told.`)) return;
    const res = await deleteSponsorDeliverableAction(i.id);
    finish(res.success, res.error, "Item removed.");
  };

  const staffStatus = async (i: ApiSponsorDeliverable, status: ApiSponsorDeliverableStatus) => {
    const res = await updateSponsorDeliverableAction(i.id, { status, version: i.updatedAt });
    finish(res.success, res.error, `"${i.title}" is now ${DELIVERABLE_STATUS[status].label.toLowerCase()}.`);
  };

  const sponsorSave = async (i: ApiSponsorDeliverable, status: ApiSponsorDeliverableStatus) => {
    const link = (proof[i.id] ?? i.proofUrl ?? "").trim();
    if (link && !/^https?:\/\/\S+$/i.test(link)) return setNotice({ tone: "error", text: "The proof link must start with http:// or https://" });
    const res = await sponsorUpdateDeliverableAction(i.id, { status, proofUrl: link, version: i.updatedAt });
    finish(res.success, res.error, "Saved. The organisers have been told.");
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone={notice.tone} title={notice.tone === "success" ? "Saved" : "Not saved"}>
          {notice.text}
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-charcoal-600">
          {items.length ? `${done} of ${items.length} delivered` : viewer === "sponsor" ? "Nothing on your checklist yet. Items appear when terms are accepted." : "No checklist items yet."}
        </p>
        {viewer === "staff" ? (
          <Button type="button" size="sm" icon={LuPlus} onClick={() => setDraft({ ...EMPTY })}>
            Add item
          </Button>
        ) : null}
      </div>
      <ul className="divide-y divide-charcoal-200 rounded-xl border border-charcoal-200 bg-white">
        {items.map((i) => {
          const s = DELIVERABLE_STATUS[i.status];
          const sponsorOwns = i.owner === "SPONSOR";
          return (
            <li key={i.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-charcoal-900">{i.title}</p>
                {i.details ? <p className="text-sm text-charcoal-700">{i.details}</p> : null}
                <p className="mt-1 flex flex-wrap gap-2 text-xs text-charcoal-500">
                  <Badge tone={sponsorOwns ? "heritage" : "neutral"}>{sponsorOwns ? (viewer === "sponsor" ? "You deliver" : "Sponsor delivers") : "Organisers deliver"}</Badge>
                  {i.dueDate ? <span>Due {day(i.dueDate)}</span> : null}
                  {i.termsVersion ? <span>From terms v{i.termsVersion}</span> : null}
                </p>
                {i.proofUrl ? (
                  <a href={i.proofUrl} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex items-center gap-1 text-sm text-brand-red hover:underline">
                    Proof <LuExternalLink aria-hidden />
                  </a>
                ) : null}
                {viewer === "sponsor" && sponsorOwns ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label htmlFor={`proof-${i.id}`} className="sr-only">
                      Proof link
                    </label>
                    <TextInput
                      id={`proof-${i.id}`}
                      className="max-w-xs"
                      placeholder="Link to the file (Drive, Dropbox...)"
                      value={proof[i.id] ?? i.proofUrl ?? ""}
                      onChange={(e) => setProof({ ...proof, [i.id]: e.target.value })}
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {(viewer === "staff" || sponsorOwns) ? (
                  <>
                    <label htmlFor={`status-${i.id}`} className="sr-only">
                      Status of {i.title}
                    </label>
                    <Select
                      id={`status-${i.id}`}
                      value={i.status}
                      onChange={(e) => void (viewer === "staff" ? staffStatus(i, e.target.value as ApiSponsorDeliverableStatus) : sponsorSave(i, e.target.value as ApiSponsorDeliverableStatus))}
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {DELIVERABLE_STATUS[st].label}
                        </option>
                      ))}
                    </Select>
                  </>
                ) : (
                  <Badge tone={s.tone}>{s.label}</Badge>
                )}
                {viewer === "sponsor" && sponsorOwns ? (
                  <Button type="button" size="sm" variant="secondary" onClick={() => void sponsorSave(i, i.status)}>
                    Save link
                  </Button>
                ) : null}
                {viewer === "staff" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={LuPencil}
                      aria-label={`Edit ${i.title}`}
                      onClick={() =>
                        setDraft({ id: i.id, version: i.updatedAt, title: i.title, details: i.details ?? "", owner: i.owner, dueDate: i.dueDate ?? "", status: i.status, proofUrl: i.proofUrl ?? "" })
                      }
                    >
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant="secondary" icon={LuTrash2} aria-label={`Remove ${i.title}`} onClick={() => void remove(i)}>
                      Remove
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <Modal
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? "Edit checklist item" : "Add checklist item"}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              Close
            </Button>
            <Button type="button" onClick={() => void save()} loading={busy} disabled={busy}>
              {draft?.id ? "Save" : "Add item"}
            </Button>
          </div>
        }
      >
        {draft ? (
          <div className="space-y-3">
            <Field label="Item" htmlFor="del-title">
              <TextInput id="del-title" maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </Field>
            <Field label="Details" htmlFor="del-details">
              <Textarea id="del-details" rows={2} maxLength={1000} value={draft.details} onChange={(e) => setDraft({ ...draft, details: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Who delivers" htmlFor="del-owner">
                <Select id="del-owner" value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value as ApiSponsorDeliverableOwner })}>
                  <option value="ORGANISER">Organisers</option>
                  <option value="SPONSOR">Sponsor</option>
                </Select>
              </Field>
              <Field label="Due date" htmlFor="del-due">
                <TextInput id="del-due" type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
              </Field>
              <Field label="Status" htmlFor="del-status">
                <Select id="del-status" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as ApiSponsorDeliverableStatus })}>
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {DELIVERABLE_STATUS[st].label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Proof link (photo, file)" htmlFor="del-proof">
              <TextInput id="del-proof" placeholder="https://..." value={draft.proofUrl} onChange={(e) => setDraft({ ...draft, proofUrl: e.target.value })} />
            </Field>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
