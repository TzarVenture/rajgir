"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCamera, LuExternalLink, LuEye, LuMapPin, LuPencil, LuPlus, LuSend, LuTrash2, LuUndo2 } from "react-icons/lu";
import {
  createTourismPackageAction,
  deleteTourismPackageAction,
  submitTourismPackageAction,
  tourismPhotoChangedAction,
  updateTourismPackageAction,
  withdrawTourismPackageAction,
} from "@/app/actions/tourism";
import { Badge, Button, Checkbox, EmptyState, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismKind, ApiTourismOwnerPackage, ApiTourismPackageInput } from "@/lib/api";
import { AMENITIES, PACKAGE_STATUS, TOURISM_KINDS, formatDay, googleMapsUrlProblem, kindLabel, priceLine } from "@/lib/tourismPackages";

const blank = (): ApiTourismPackageInput => ({
  kind: "STAY",
  title: "",
  summary: "",
  description: "",
  includes: [],
  amenities: [],
  priceInr: 0,
  runnerDiscountPct: 0,
  capacityPerDay: 1,
  totalCapacity: null,
  maxGuestsPerUnit: 2,
  durationNights: 0,
  minNights: 1,
  maxNights: 3,
  availableFrom: "",
  availableTo: "",
  cancellationPolicy: "",
  mapsUrl: "",
});

export const inputOf = (p: ApiTourismOwnerPackage): ApiTourismPackageInput => ({
  kind: p.kind,
  title: p.title,
  summary: p.summary,
  description: p.description,
  includes: p.includes,
  amenities: p.amenities ?? [],
  priceInr: p.priceInr,
  runnerDiscountPct: p.runnerDiscountPct,
  capacityPerDay: p.capacityPerDay,
  totalCapacity: p.totalCapacity ?? null,
  maxGuestsPerUnit: p.maxGuestsPerUnit,
  durationNights: p.durationNights,
  minNights: p.minNights,
  maxNights: p.maxNights,
  availableFrom: p.availableFrom,
  availableTo: p.availableTo,
  cancellationPolicy: p.cancellationPolicy,
  mapsUrl: p.mapsUrl ?? "",
});

const totalBookings = (p: ApiTourismOwnerPackage) => Object.values(p.bookingCounts).reduce((a, b) => a + (b ?? 0), 0);

/**
 * The partner's package list and editor. Drafts can be prepared at any time; publishing needs an approved partner
 * account and a staff review. On a live package, only changing the price or Google Maps link sends it back to review.
 */
export function PackageManager({ partnerStatus, packages }: { partnerStatus: string; packages: ApiTourismOwnerPackage[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; value: ApiTourismPackageInput; live: boolean; version?: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  const approved = partnerStatus === "approved";

  const run = async (id: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusyId(id);
    setMessage(null);
    const res = await fn();
    setBusyId(null);
    setMessage(res.success ? { tone: "success", text: ok } : { tone: "error", text: res.error ?? "Something went wrong." });
    if (res.success) router.refresh();
  };

  const uploadPhoto = async (file: File) => {
    const id = photoFor;
    if (!id) return;
    if (file.size > 3 * 1024 * 1024) {
      setMessage({ tone: "error", text: "The photo must be 3 MB or smaller." });
      return;
    }
    setBusyId(id);
    setMessage(null);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch(`/api/tourism/packages/${id}/photo`, { method: "POST", body }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    setBusyId(null);
    setPhotoFor(null);
    if (!res?.ok) {
      setMessage({ tone: "error", text: json?.error ?? "The photo could not be uploaded." });
      return;
    }
    await tourismPhotoChangedAction();
    setMessage(
      json?.backToReview
        ? { tone: "warning", text: "Photo updated. Because guests would see a new photo, the package is back in review and hidden until approved." }
        : { tone: "success", text: "Photo updated." },
    );
    router.refresh();
  };

  const removePhoto = async (id: string) => {
    setBusyId(id);
    const res = await fetch(`/api/tourism/packages/${id}/photo`, { method: "DELETE" }).catch(() => null);
    setBusyId(null);
    if (!res?.ok) {
      setMessage({ tone: "error", text: "The photo could not be removed." });
      return;
    }
    const json = await res.json().catch(() => null);
    await tourismPhotoChangedAction();
    setMessage(
      json?.backToReview
        ? { tone: "warning", text: "Photo removed. The package is back in review and hidden until approved." }
        : { tone: "success", text: "Photo removed." },
    );
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {!approved ? (
        <Notice tone="warning" title="Your partner account is awaiting approval">
          You can prepare packages now. You can submit them for review once the organisers approve your partner account.
        </Notice>
      ) : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <div className="flex justify-end">
        <Button size="md" icon={LuPlus} onClick={() => setEditing({ id: null, value: blank(), live: false })}>
          New package
        </Button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void uploadPhoto(f);
        }}
      />

      {packages.length === 0 ? (
        <EmptyState
          icon={LuPlus}
          title="No packages yet"
          description="Add your first room type, stay package, transfer or tour. Guests see it on the Tourism page once the organisers approve it."
        />
      ) : (
        <div className="space-y-3">
          {packages.map((p) => {
            const st = PACKAGE_STATUS[p.status];
            const busy = busyId === p.id;
            const n = totalBookings(p);
            return (
              <article key={p.id} className="flex flex-col gap-4 rounded-card border border-charcoal-200 bg-white p-4 sm:flex-row">
                <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-btn bg-surface-soft sm:h-24 sm:w-36">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoFor(p.id);
                        fileInput.current?.click();
                      }}
                      className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs font-semibold text-charcoal-500 hover:text-brand-red"
                    >
                      <LuCamera className="h-5 w-5" aria-hidden /> Add photo
                    </button>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <Badge tone="heritage">{kindLabel(p.kind)}</Badge>
                    {p.featured ? <Badge tone="brand">Featured</Badge> : null}
                  </div>
                  <h3 className="mt-1.5 text-base font-bold">{p.title}</h3>
                  <p className="text-sm text-charcoal-600">
                    {priceLine(p)} · {p.capacityPerDay} {p.kind === "STAY" ? "room" : "place"}
                    {p.capacityPerDay === 1 ? "" : "s"} per date
                    {p.totalCapacity != null ? ` · ${p.totalCapacity} total slots` : ""} · {formatDay(p.availableFrom)} – {formatDay(p.availableTo)}
                  </p>
                  <p className="text-xs text-charcoal-500">
                    {n} booking{n === 1 ? "" : "s"}
                    {p.bookingCounts.REQUESTED ? ` · ${p.bookingCounts.REQUESTED} waiting for you` : ""}
                    {p.bookingCounts.CONFIRMED ? ` · ${p.bookingCounts.CONFIRMED} confirmed` : ""}
                  </p>
                  {p.adminNote && (p.status === "REJECTED" || p.status === "HIDDEN") ? (
                    <p className="mt-2 rounded-btn bg-red-50 px-3 py-2 text-xs text-red-800">
                      <strong>From the organisers:</strong> {p.adminNote}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" icon={LuPencil} disabled={busy} onClick={() => setEditing({ id: p.id, value: inputOf(p), live: p.status === "APPROVED", version: p.updatedAt })}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={LuCamera}
                      disabled={busy}
                      onClick={() => {
                        setPhotoFor(p.id);
                        fileInput.current?.click();
                      }}
                    >
                      {p.imageUrl ? "Change photo" : "Add photo"}
                    </Button>
                    {p.imageUrl ? (
                      <Button size="sm" variant="tertiary" disabled={busy} onClick={() => removePhoto(p.id)}>
                        Remove photo
                      </Button>
                    ) : null}
                    {p.status === "DRAFT" || p.status === "REJECTED" || p.status === "HIDDEN" ? (
                      <Button
                        size="sm"
                        icon={LuSend}
                        loading={busy}
                        disabled={!approved}
                        onClick={() => run(p.id, () => submitTourismPackageAction(p.id), "Submitted. The organisers will review it shortly.")}
                      >
                        Submit for review
                      </Button>
                    ) : null}
                    {p.status === "PENDING" || p.status === "APPROVED" ? (
                      <Button size="sm" variant="tertiary" icon={LuUndo2} disabled={busy} onClick={() => run(p.id, () => withdrawTourismPackageAction(p.id), "Withdrawn. It is no longer shown to guests.")}>
                        Withdraw
                      </Button>
                    ) : null}
                    {p.status === "APPROVED" ? (
                      <Link href={`/tourism/${p.id}`} target="_blank" className="inline-flex items-center gap-1 px-2 text-sm font-semibold text-brand-red hover:underline">
                        <LuEye className="h-4 w-4" aria-hidden /> View live
                      </Link>
                    ) : null}
                    {p.mapsUrl && !googleMapsUrlProblem(p.mapsUrl) ? (
                      <a
                        href={p.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 text-sm font-semibold text-charcoal-700 hover:text-brand-red hover:underline"
                      >
                        <LuMapPin className="h-4 w-4" aria-hidden /> Google Maps
                      </a>
                    ) : null}
                    {n === 0 ? (
                      <Button
                        size="sm"
                        variant="tertiary"
                        icon={LuTrash2}
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Delete "${p.title}"? This cannot be undone.`)) void run(p.id, () => deleteTourismPackageAction(p.id), "Package deleted.");
                        }}
                      >
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <PackageEditor
          key={editing.id ?? "new"}
          initial={editing.value}
          isNew={editing.id === null}
          live={editing.live}
          onClose={() => setEditing(null)}
          onSave={async (value) => {
            const res = editing.id
              ? await updateTourismPackageAction(editing.id, { ...value, version: editing.version })
              : await createTourismPackageAction(value);
            if (!res.success) return res.error ?? "We could not save this package.";
            setEditing(null);
            const backToReview = editing.live && res.data?.status === "PENDING";
            setMessage({
              tone: backToReview ? "warning" : "success",
              text: editing.id
                ? backToReview
                  ? "Saved. Because the price or Google Maps link changed, the package is back in review and hidden until approved."
                  : "Saved."
                : "Draft saved. Add a photo, then submit it for review.",
            });
            router.refresh();
            return null;
          }}
        />
      ) : null}
    </div>
  );
}

function NumberField({ id, label, value, onChange, min, max, hint }: { id: string; label: string; value: number; onChange: (n: number) => void; min: number; max: number; hint?: string }) {
  return (
    <Field label={label} htmlFor={id} required hint={hint}>
      <TextInput id={id} type="number" inputMode="numeric" min={min} max={max} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))} required />
    </Field>
  );
}

export function PackageEditor({
  initial,
  isNew,
  live,
  onClose,
  onSave,
  staff = false,
}: {
  initial: ApiTourismPackageInput;
  isNew: boolean;
  live: boolean;
  onClose: () => void;
  /** Staff edits also send a reason (shown to the partner, kept in the audit log). */
  onSave: (value: ApiTourismPackageInput, reason: string) => Promise<string | null>;
  staff?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [v, setV] = useState(initial);
  const [includeItems, setIncludeItems] = useState<string[]>(() =>
    initial.includes.length > 0 ? initial.includes.slice(0, 8) : ["", ""],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ApiTourismPackageInput>(k: K, val: ApiTourismPackageInput[K]) => setV((cur) => ({ ...cur, [k]: val }));
  const kind = TOURISM_KINDS.find((k) => k.value === v.kind);

  const save = async () => {
    setError(null);
    const value: ApiTourismPackageInput = {
      ...v,
      includes: includeItems.map((s) => s.trim()).filter(Boolean).slice(0, 8),
      mapsUrl: (v.mapsUrl ?? "").trim(),
    };
    const nums = [value.priceInr, value.runnerDiscountPct, value.capacityPerDay, value.maxGuestsPerUnit, value.durationNights, value.minNights, value.maxNights];
    if (nums.some((n) => !Number.isInteger(n))) return setError("Fill in every number (whole numbers only).");
    if (value.priceInr < 1) return setError("Enter a price of at least ₹1.");
    if (!value.availableFrom || !value.availableTo) return setError("Choose the dates this is available.");
    if (value.availableTo < value.availableFrom) return setError('"Available to" must be on or after "available from".');
    const mapsErr = googleMapsUrlProblem(value.mapsUrl, { required: isNew || !staff });
    if (mapsErr) return setError(mapsErr);
    if (staff && reason.trim().length < 3) return setError("Give a short reason for the change (the partner sees it).");
    setBusy(true);
    const err = await onSave(value, reason.trim());
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={isNew ? "New package" : "Edit package"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="md" onClick={save} loading={busy}>
            {isNew ? "Save draft" : "Save changes"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {staff ? (
          <Notice tone="info">
            You are editing as the organisers. The package keeps its current status (no new review), existing bookings keep their price, and the
            partner is told what changed and why.
          </Notice>
        ) : live ? (
          <Notice tone="info">
            This package is live. Changes go live immediately — only changing the <strong>price</strong> or <strong>Google Maps link</strong> sends it
            back to the organisers for review (hidden until approved). Existing bookings keep their price and details.
          </Notice>
        ) : null}

        <Field label="What are you offering?" htmlFor="pk-kind" required hint={kind?.hint}>
          <Select id="pk-kind" value={v.kind} onChange={(e) => set("kind", e.target.value as ApiTourismKind)}>
            {TOURISM_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title" htmlFor="pk-title" required>
          <TextInput id="pk-title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={120} placeholder="Deluxe double room near the Stupa" />
        </Field>
        <Field label="Short summary" htmlFor="pk-summary" required hint="One or two lines shown on the Tourism page (10–280 characters).">
          <TextInput id="pk-summary" value={v.summary} onChange={(e) => set("summary", e.target.value)} maxLength={280} />
        </Field>
        <Field label="Full description" htmlFor="pk-desc" required hint="Rooms, amenities, timings, pick-up points… (at least 20 characters).">
          <Textarea id="pk-desc" value={v.description} onChange={(e) => set("description", e.target.value)} rows={5} maxLength={4000} />
        </Field>
        <Field label="What's included" htmlFor="pk-incl-0" hint="Up to 8 items, max 80 characters each (e.g. Breakfast, Race-morning shuttle).">
          <div className="space-y-2">
            {includeItems.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <TextInput
                    id={`pk-incl-${idx}`}
                    value={item}
                    maxLength={80}
                    placeholder={`Item ${idx + 1} (e.g. ${idx === 0 ? "Breakfast included" : idx === 1 ? "Race-morning shuttle" : "Late check-out"})`}
                    onChange={(e) => {
                      const next = [...includeItems];
                      next[idx] = e.target.value;
                      setIncludeItems(next);
                    }}
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-charcoal-400 tabular-nums">
                    {item.length}/80
                  </span>
                </div>
                {includeItems.length > 1 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`Remove item ${idx + 1}`}
                    onClick={() => setIncludeItems(includeItems.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            ))}
            {includeItems.length < 8 ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIncludeItems([...includeItems, ""])}
              >
                + Add item ({includeItems.length}/8)
              </Button>
            ) : null}
          </div>
        </Field>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-charcoal-800">Amenities of this {v.kind === "STAY" ? "room" : "offer"}</legend>
          <p className="mb-2 text-xs text-charcoal-500">Guests can filter on these. Property-wide amenities are set in Partner Profile &amp; Settings.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {AMENITIES.map((a) => (
              <Checkbox
                key={a.value}
                id={`pk-amenity-${a.value}`}
                checked={(v.amenities ?? []).includes(a.value)}
                onChange={(e) =>
                  set("amenities", e.target.checked ? [...(v.amenities ?? []), a.value] : (v.amenities ?? []).filter((x) => x !== a.value))
                }
              >
                {a.label}
              </Checkbox>
            ))}
          </div>
        </fieldset>

        <div className={v.kind === "STAY" ? "grid gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"}>
          <NumberField id="pk-price" label={`Price (₹ per ${v.kind === "STAY" ? "room per night" : v.kind === "PACKAGE" || v.kind === "OTHER" ? "person" : "seat"})`} value={v.priceInr} onChange={(n) => set("priceInr", n)} min={1} max={1000000} />
          <NumberField id="pk-disc" label="Runner discount (%)" value={v.runnerDiscountPct} onChange={(n) => set("runnerDiscountPct", n)} min={0} max={90} hint="For runners with a paid race entry." />
          <NumberField
            id="pk-cap"
            label={v.kind === "STAY" ? "Rooms per night" : "Places per date"}
            value={v.capacityPerDay}
            onChange={(n) => set("capacityPerDay", n)}
            min={1}
            max={1000}
            hint="How many you can sell for each date."
          />
          {v.kind !== "STAY" ? (
            <Field
              label="Total slots (optional)"
              htmlFor="pk-total-cap"
              hint="Max across all dates (e.g. 100 or 200). Leave blank for unlimited."
            >
              <TextInput
                id="pk-total-cap"
                type="number"
                inputMode="numeric"
                min={1}
                max={10000}
                placeholder="Unlimited"
                value={v.totalCapacity ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) set("totalCapacity", null);
                  else {
                    const n = Number.parseInt(raw, 10);
                    if (Number.isFinite(n)) set("totalCapacity", n);
                  }
                }}
              />
            </Field>
          ) : null}
        </div>

        {v.kind === "STAY" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField id="pk-guests" label="Guests per room" value={v.maxGuestsPerUnit} onChange={(n) => set("maxGuestsPerUnit", n)} min={1} max={20} />
            <NumberField id="pk-min" label="Minimum nights" value={v.minNights} onChange={(n) => set("minNights", n)} min={1} max={30} />
            <NumberField id="pk-max" label="Maximum nights" value={v.maxNights} onChange={(n) => set("maxNights", n)} min={1} max={30} />
          </div>
        ) : null}
        {v.kind === "PACKAGE" ? (
          <NumberField id="pk-nights" label="Nights included" value={v.durationNights} onChange={(n) => set("durationNights", n)} min={0} max={14} hint="0 for a day package." />
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Available from" htmlFor="pk-from" required>
            <TextInput id="pk-from" type="date" value={v.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} />
          </Field>
          <Field label="Available to (last date)" htmlFor="pk-to" required hint={v.kind === "STAY" ? "The last night guests can stay." : "The last date of service."}>
            <TextInput id="pk-to" type="date" value={v.availableTo} onChange={(e) => set("availableTo", e.target.value)} />
          </Field>
        </div>

        <Field
          label="Google Maps link"
          htmlFor="pk-maps-url"
          required={isNew || !staff}
          hint="In Google Maps, open the location → click Share → Copy link, then paste it here (e.g. https://maps.app.goo.gl/... or https://www.google.com/maps/...)."
        >
          <TextInput
            id="pk-maps-url"
            type="url"
            inputMode="url"
            value={v.mapsUrl ?? ""}
            onChange={(e) => set("mapsUrl", e.target.value)}
            maxLength={500}
            placeholder="https://maps.app.goo.gl/..."
            required={isNew || !staff}
          />
          {v.mapsUrl?.trim() && !googleMapsUrlProblem(v.mapsUrl) ? (
            <a
              href={v.mapsUrl.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              <LuExternalLink className="h-3.5 w-3.5" aria-hidden /> Test link in Google Maps
            </a>
          ) : v.mapsUrl?.trim() ? (
            <p className="mt-1 text-xs text-red-700">{googleMapsUrlProblem(v.mapsUrl)}</p>
          ) : null}
        </Field>

        <Field label="Cancellation policy" htmlFor="pk-policy" required hint="Shown to guests before they book. Refunds follow this policy.">
          <Textarea
            id="pk-policy"
            value={v.cancellationPolicy}
            onChange={(e) => set("cancellationPolicy", e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Free cancellation until 7 days before arrival. 50% refund after that. No refund for no-shows."
          />
        </Field>

        {staff ? (
          <Field label="Reason for the change" htmlFor="pk-reason" required hint="Shown to the partner and kept in the audit log.">
            <Textarea id="pk-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="Price corrected to match the agreed rate card." />
          </Field>
        ) : null}

        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </Modal>
  );
}
