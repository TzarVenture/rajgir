"use client";

import { useState } from "react";
import { LuCheck, LuCopy, LuDownload, LuPencil, LuPlus, LuQrCode, LuTrash2 } from "react-icons/lu";
import type { ActionResult } from "@/app/actions/dashboard";
import type { ApiReferralLink, ApiReferralLinkInput, ApiReferralLinkUpdate, ApiReferralOverview } from "@/lib/api";
import { formatDate } from "@/lib/event";
import { REFERRAL_DESTINATIONS, destinationLabel } from "@/lib/influencers";
import { Badge, Button, Field, Modal, Notice, Select, StatCard, TextInput, buttonClasses } from "@/components/ui";
import { useRun } from "./useRun";

export interface ReferralLinkActions {
  create: (input: ApiReferralLinkInput) => Promise<ActionResult>;
  update: (id: string, input: ApiReferralLinkUpdate) => Promise<ActionResult>;
  /** Works only for a link nobody has used. */
  remove: (id: string) => Promise<ActionResult>;
}

/** A referral link with its full address and QR code, prepared on the server. */
export type ShareableLink = ApiReferralLink & { url: string; qr: string };

const n = (value: number) => value.toLocaleString("en-IN");

export function ReferralTotals({ totals }: { totals: ApiReferralOverview["totals"] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Clicks" value={n(totals.clicks)} hint="Times your links were opened" />
      <StatCard label="Visitors" value={n(totals.visitors)} hint="Different people" />
      <StatCard label="Signups" value={n(totals.signups)} hint="Accounts created" />
      <StatCard label="Paid" value={n(totals.paid)} hint="Race registrations paid" />
    </div>
  );
}

/** Clicks and signups per day. Days without either are left out. */
export function ReferralDays({ daily }: { daily: ApiReferralOverview["daily"] }) {
  const days = daily.filter((d) => d.clicks || d.signups).reverse();
  if (!days.length) return <p className="text-sm text-charcoal-500">No clicks or signups in the last 30 days.</p>;
  return (
    <div className="max-h-80 overflow-y-auto rounded-card border border-charcoal-200">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Clicks and signups by date, last 30 days</caption>
        <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
          <tr>
            <th scope="col" className="px-4 py-2">Date</th>
            <th scope="col" className="px-4 py-2 text-right">Clicks</th>
            <th scope="col" className="px-4 py-2 text-right">Signups</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-charcoal-100">
          {days.map((d) => (
            <tr key={d.date}>
              <td className="px-4 py-2">{formatDate(`${d.date}T12:00:00+05:30`)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{n(d.clicks)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{n(d.signups)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return (
    <Button size="sm" variant="secondary" icon={state === "copied" ? LuCheck : LuCopy} onClick={copy}>
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Select and copy the link" : "Copy link"}</span>
    </Button>
  );
}

/** Referral links with their results: create, edit, switch on or off, delete while unused, copy, QR code. */
export function ReferralLinks({
  links,
  maxLinks,
  actions,
  canEdit = true,
  blocked,
}: {
  links: ShareableLink[];
  maxLinks: number;
  actions: ReferralLinkActions;
  canEdit?: boolean;
  /** Why no link counts right now, e.g. referral access is off. Links that are on then show as not working. */
  blocked?: string;
}) {
  const { pending, error, setError, run } = useRun();
  const [form, setForm] = useState<{ id: string | null; label: string; code: string; destination: string } | null>(null);
  const [removing, setRemoving] = useState<ShareableLink | null>(null);
  const [qr, setQr] = useState<ShareableLink | null>(null);
  const active = links.filter((l) => l.isActive).length;

  function open(link?: ShareableLink) {
    setError("");
    setForm(link ? { id: link.id, label: link.label, code: link.code, destination: link.destination } : { id: null, label: "", code: "", destination: "/" });
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const { id, label, code, destination } = form;
    run(() => (id ? actions.update(id, { label, destination }) : actions.create({ label, code: code.trim() || undefined, destination })), () => setForm(null));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-charcoal-600">
          {active} of {maxLinks} links switched on
        </p>
        {canEdit ? (
          <Button size="md" icon={LuPlus} disabled={pending || active >= maxLinks} onClick={() => open()}>
            Create link
          </Button>
        ) : null}
      </div>
      {blocked && active ? (
        <Notice tone="warning" title="These links are not counting">
          {blocked}
        </Notice>
      ) : null}
      {error && !form && !removing ? <Notice tone="error">{error}</Notice> : null}
      {links.length === 0 ? <p className="text-sm text-charcoal-500">No links yet. Make one for each place you share it, for example Instagram and YouTube.</p> : null}

      <ul className="space-y-3">
        {links.map((l) => (
          <li key={l.id} className="rounded-card border border-charcoal-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-charcoal-900">
                  {l.label}
                  <Badge tone={!l.isActive ? "neutral" : blocked ? "warning" : "success"}>{!l.isActive ? "Off" : blocked ? "Not working" : "On"}</Badge>
                </p>
                <p className="mt-0.5 select-all break-all font-mono text-sm text-charcoal-700">{l.url}</p>
                <p className="mt-0.5 text-xs text-charcoal-500">
                  Opens: {destinationLabel(l.destination)} · Created {formatDate(l.createdAt)}
                </p>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {([["Clicks", l.clicks], ["Visitors", l.visitors], ["Signups", l.signups], ["Paid", l.paid]] as const).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-charcoal-500">{label}</dt>
                  <dd className="font-semibold tabular-nums text-charcoal-900">{n(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={l.url} />
              <Button size="sm" variant="secondary" icon={LuQrCode} onClick={() => setQr(l)}>
                QR code
              </Button>
              {canEdit ? (
                <>
                  <Button size="sm" variant="secondary" icon={LuPencil} disabled={pending} onClick={() => open(l)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => actions.update(l.id, { isActive: !l.isActive }))}>
                    {l.isActive ? "Switch off" : "Switch on"}
                  </Button>
                  {l.clicks || l.signups ? null : (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={LuTrash2}
                      disabled={pending}
                      onClick={() => {
                        setError("");
                        setRemoving(l);
                      }}
                    >
                      Delete
                    </Button>
                  )}
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? "Edit link" : "Create link"}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Field label="Name" htmlFor="ref-label" required hint="Only you and the organisers see this">
              <TextInput id="ref-label" required maxLength={60} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Instagram bio" />
            </Field>
            {form.id ? null : (
              <Field label="Code" htmlFor="ref-code" hint="Optional. 4 to 24 letters, digits or dashes. Leave empty and we make one.">
                <TextInput id="ref-code" maxLength={24} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. RAVI10" />
              </Field>
            )}
            <Field label="Page it opens" htmlFor="ref-destination">
              <Select id="ref-destination" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}>
                {REFERRAL_DESTINATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" disabled={pending} onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button type="submit" size="md" loading={pending}>
                {form.id ? "Save" : "Create link"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete link">
        {removing ? (
          <div className="space-y-4">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <p className="text-sm text-charcoal-700">
              Delete &ldquo;{removing.label}&rdquo;? If you already shared <span className="break-all font-mono">{removing.url}</span>, it will stop working. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" disabled={pending} onClick={() => setRemoving(null)}>
                Keep link
              </Button>
              <Button size="md" loading={pending} onClick={() => run(() => actions.remove(removing.id), () => setRemoving(null))}>
                Delete link
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal open={Boolean(qr)} onClose={() => setQr(null)} title={qr ? `QR code: ${qr.label}` : ""}>
        {qr ? (
          <div className="space-y-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
            <img src={qr.qr} alt={`QR code for ${qr.url}`} className="mx-auto h-56 w-56" />
            <p className="break-all font-mono text-sm text-charcoal-700">{qr.url}</p>
            <a href={qr.qr} download={`${qr.code}.svg`} className={buttonClasses({ variant: "secondary", size: "md" })}>
              <LuDownload className="h-4 w-4" aria-hidden /> Download
            </a>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
