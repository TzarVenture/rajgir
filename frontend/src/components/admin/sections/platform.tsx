"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { LuArrowRight, LuMap, LuPlus, LuUpload, LuX } from "react-icons/lu";
import {
  adminCreatePaymentAction,
  adminCreateUserAction,
  adminDeleteEventAction,
  adminDeleteUserAction,
  adminSetUserStatusAction,
  adminUpdatePaymentStatusAction,
  adminUpdatePermissionAction,
  adminUpdateUserAction,
  adminUpsertEventAction,
  adminUpsertSettingAction,
} from "@/app/actions/adminOps";
import type {
  ApiAdminPermissionProfile,
  ApiAdminUser,
  ApiAuditLog,
  ApiEventCategoryConfig,
  ApiPaymentTransaction,
  ApiPlatformSetting,
} from "@/lib/api";
import { Badge, Button, Checkbox, ChoiceChip, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import { formatIstDate, istInputToIso, isoToIstInput, registrationStateOf } from "@/lib/raceCategory";
import { mapsDirectionsUrl } from "@/lib/raceVenues";
import { EMPTY_RACE_LOCATION, RaceLocationFields, locationPoint, type RaceLocationForm } from "@/components/admin/raceDay/RaceLocationFields";
import { RouteEditor } from "@/components/raceRoute/RouteEditor";
import { AdminTable, EmptyRow, FormActions, Panel, PersonCell, StatusBadge, Toolbar, formatDateTime, formatINR, matches, td, useAdminAction } from "@/components/admin/shared";

// ------------------------------------------------------------------------------------------------
// Events (race categories)
// ------------------------------------------------------------------------------------------------

type EventForm = {
  id?: string;
  originalDistance?: string;
  distance: string;
  title: string;
  fee: string;
  minAge: string;
  startTime: string;
  cutoffMinutes: string;
  capacity: string;
  isTimed: boolean;
  isActive: boolean;
  /** Registration window as datetime-local values in IST; "" = no limit. */
  opensAt: string;
  closesAt: string;
  description: string;
  terrain: string;
  imageUrl: string;
  perks: [string, string, string];
  /** Race location (start point): Google Maps link, coordinates, name, directions, check-in radius. */
  location: RaceLocationForm;
};
const EMPTY_EVENT: EventForm = { location: EMPTY_RACE_LOCATION, distance: "", title: "", fee: "", minAge: "", startTime: "06:00", cutoffMinutes: "", capacity: "", isTimed: true, isActive: true, opensAt: "", closesAt: "", description: "", terrain: "", imageUrl: "", perks: ["", "", ""] };

/** Registration status of a category for staff: paused, then the registration window, then capacity. */
function categoryStatus(ev: ApiEventCategoryConfig, left: number): { status: string; label: string } {
  if (!ev.isActive) return { status: "PAUSED", label: "Paused" };
  const state = registrationStateOf(ev);
  if (state === "NOT_YET_OPEN") return { status: "PENDING", label: `Opens ${formatIstDate(ev.registrationOpensAt!)}` };
  if (state === "CLOSED") return { status: "CLOSED", label: "Registration closed" };
  return left === 0 ? { status: "FULL", label: "Full" } : { status: "ACTIVE", label: "Open" };
}

export function EventsSection({ events }: { events: ApiEventCategoryConfig[] }) {
  const { run, confirmRun, pending, showError } = useAdminAction();
  const [mode, setMode] = useState<"closed" | "add" | "edit">("closed");
  const [form, setForm] = useState<EventForm>(EMPTY_EVENT);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [routeFor, setRouteFor] = useState<ApiEventCategoryConfig | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<EventForm>) => setForm((f) => ({ ...f, ...patch }));

  const uploadCategoryImage = async (file: File) => {
    setImageError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setImageError("Use a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImageError("The image must be 5 MB or smaller.");
      return;
    }
    setImageUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/admin/events/image", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { imageUrl?: string; error?: string } | null;
      if (!res.ok || !json?.imageUrl) {
        setImageError(json?.error ?? "The image could not be uploaded.");
        return;
      }
      set({ imageUrl: json.imageUrl });
    } catch {
      setImageError("The image could not be uploaded.");
    } finally {
      setImageUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const distance = form.distance.trim();
    if (mode === "add" && events.some((ev) => ev.distance.toLowerCase() === distance.toLowerCase())) {
      showError(`${distance} already exists. Use Edit on that category instead.`);
      return;
    }
    const registrationOpensAt = istInputToIso(form.opensAt);
    const registrationClosesAt = istInputToIso(form.closesAt);
    if (registrationOpensAt && registrationClosesAt && Date.parse(registrationOpensAt) >= Date.parse(registrationClosesAt)) {
      showError("Registration must open before it closes.");
      return;
    }
    const loc = form.location;
    const point = locationPoint(loc);
    if ((loc.latitude.trim() || loc.longitude.trim()) && !point) {
      showError("The race location's latitude and longitude are not valid. Press Fetch location again, or fix them by hand.");
      return;
    }
    const radius = Number(loc.radius || "300");
    if (!Number.isInteger(radius) || radius < 50 || radius > 5000) {
      showError("The check-in radius must be between 50 and 5000 metres.");
      return;
    }
    run(
      () =>
        adminUpsertEventAction({
          ...(form.id && form.originalDistance && distance !== form.originalDistance ? { id: form.id } : {}),
          distance,
          title: form.title.trim(),
          fee: Number(form.fee),
          minAge: Number(form.minAge),
          startTime: form.startTime,
          cutoffMinutes: Number(form.cutoffMinutes),
          capacity: Number(form.capacity),
          isTimed: form.isTimed,
          isActive: form.isActive,
          registrationOpensAt,
          registrationClosesAt,
          description: form.description.trim() || null,
          terrain: form.terrain.trim() || null,
          imageUrl: form.imageUrl.trim() || null,
          perks: form.perks.map((p) => p.trim()).filter(Boolean),
          // No coordinates but a link: the API reads them from the link. Neither: the location is cleared.
          mapsLink: loc.mapsLink.trim() || null,
          latitude: point?.latitude ?? null,
          longitude: point?.longitude ?? null,
          locationName: loc.locationName.trim() || null,
          locationDirections: loc.locationDirections.trim() || null,
          checkInRadiusM: radius,
        }),
      `${distance} saved.`,
      () => setMode("closed"),
    );
  };

  return (
    <div className="space-y-4">
      <Toolbar>
        <Button
          type="button"
          size="sm"
          variant="primary"
          icon={LuPlus}
          onClick={() => {
            setForm(EMPTY_EVENT);
            setImageError(null);
            setMode("add");
          }}
        >
          Add category
        </Button>
      </Toolbar>
      <p className="text-xs text-charcoal-500">
        These categories are what the home page, races page, runner registration and school / corporate / team rosters show and accept.
        Fee and age changes apply to new registrations; existing ones keep what they paid. A category with registrations cannot be deleted: pause it
        to close registration and hide it from the website. Set registration opening and closing times (IST) to open and close entries
        automatically: outside that window the race stays on the website but cannot be booked. Runners can always register and choose their
        race later from their portal. Use Route map to upload each race&apos;s course (GPX) and mark water, medical and other points: the website
        then shows the map instead of the category&apos;s fallback image.
      </p>
      <AdminTable columns={["Distance", "Title", "Fee", "Min. age", "Start / cut-off", "Location", "Route map", "Registrations", "Registration window", "Timing", "Status", ""]} isEmpty={events.length === 0} empty="No race categories." caption="Race categories">
        {events.map((ev) => {
          const used = ev.registrationsCount ?? 0;
          const left = Math.max(0, ev.capacity - used);
          return (
          <tr key={ev.id}>
            <td className={`${td} font-bold text-charcoal-900`}>{ev.distance}</td>
            <td className={td}>{ev.title}</td>
            <td className={`${td} font-semibold`}>{formatINR(ev.fee)}</td>
            <td className={td}>{ev.minAge}+</td>
            <td className={`${td} text-xs`}>
              {ev.startTime} / {ev.cutoffMinutes} min
            </td>
            <td className={`${td} text-xs`}>
              {ev.latitude != null && ev.longitude != null ? (
                <>
                  <span className="font-semibold text-charcoal-900">{ev.locationName || "Location set"}</span>
                  <a
                    href={mapsDirectionsUrl({ latitude: ev.latitude, longitude: ev.longitude })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block font-semibold text-brand-red hover:underline"
                  >
                    Open map
                  </a>
                </>
              ) : (
                <Badge tone="warning">Not set</Badge>
              )}
            </td>
            <td className={`${td} text-xs`}>
              {ev.hasRoute ? (
                <>
                  <Badge tone="success">Live</Badge>
                  <span className="mt-1 block text-charcoal-600">
                    {ev.routeDistanceM ? `${(ev.routeDistanceM / 1000).toFixed(2)} km` : ""}
                    {ev.routePointCount ? ` · ${ev.routePointCount} point${ev.routePointCount === 1 ? "" : "s"}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <Badge tone="warning">Missing</Badge>
                  <span className="mt-1 block text-charcoal-500">{ev.imageUrl ? "Fallback image shown" : "Default photo shown"}</span>
                </>
              )}
            </td>
            <td className={`${td} text-xs`}>
              <span className="font-semibold text-charcoal-900">{used}</span> / {ev.capacity}
              <br />
              <span className={left === 0 ? "font-semibold text-[#B91C1C]" : "text-charcoal-500"}>{left === 0 ? "Full" : `${left} left`}</span>
            </td>
            <td className={`${td} text-xs`}>
              {ev.registrationOpensAt ? `From ${formatDateTime(ev.registrationOpensAt)}` : "No opening date"}
              <br />
              {ev.registrationClosesAt ? `Until ${formatDateTime(ev.registrationClosesAt)}` : "No closing date"}
            </td>
            <td className={td}>
              <Badge tone={ev.isTimed ? "info" : "neutral"}>{ev.isTimed ? "Timed" : "Not timed"}</Badge>
            </td>
            <td className={td}>
              <StatusBadge {...categoryStatus(ev, left)} />
            </td>
            <td className={td}>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setForm({
                      id: ev.id,
                      originalDistance: ev.distance,
                      distance: ev.distance,
                      title: ev.title,
                      fee: String(ev.fee),
                      minAge: String(ev.minAge),
                      startTime: ev.startTime,
                      cutoffMinutes: String(ev.cutoffMinutes),
                      capacity: String(ev.capacity),
                      isTimed: ev.isTimed,
                      isActive: ev.isActive,
                      opensAt: isoToIstInput(ev.registrationOpensAt),
                      closesAt: isoToIstInput(ev.registrationClosesAt),
                      description: ev.description ?? "",
                      terrain: ev.terrain ?? "",
                      imageUrl: ev.imageUrl ?? "",
                      perks: [
                        Array.isArray(ev.perks) ? (ev.perks[0] ?? "") : "",
                        Array.isArray(ev.perks) ? (ev.perks[1] ?? "") : "",
                        Array.isArray(ev.perks) ? (ev.perks[2] ?? "") : "",
                      ],
                      location: {
                        mapsLink: ev.mapsLink ?? "",
                        locationName: ev.locationName ?? "",
                        locationDirections: ev.locationDirections ?? "",
                        latitude: ev.latitude != null ? String(ev.latitude) : "",
                        longitude: ev.longitude != null ? String(ev.longitude) : "",
                        radius: String(ev.checkInRadiusM ?? 300),
                      },
                    });
                    setImageError(null);
                    setMode("edit");
                  }}
                >
                  Edit
                </Button>
                <Button type="button" size="sm" variant="secondary" icon={LuMap} onClick={() => setRouteFor(ev)}>
                  Route map
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pending || used > 0}
                  title={used > 0 ? `${used} registration${used === 1 ? "" : "s"} use this category. Pause it instead.` : undefined}
                  onClick={() =>
                    confirmRun(
                      `Delete race category ${ev.distance} (${ev.title})? It will disappear from the website and can no longer be chosen.`,
                      () => adminDeleteEventAction(ev.id),
                      `${ev.distance} deleted.`,
                    )
                  }
                >
                  Delete
                </Button>
              </div>
            </td>
          </tr>
          );
        })}
      </AdminTable>

      <RouteEditor category={routeFor} onClose={() => setRouteFor(null)} />

      <Modal open={mode !== "closed"} onClose={() => setMode("closed")} title={mode === "edit" ? `Edit ${form.distance}` : "Add race category"} size="lg">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field htmlFor="ev-dist" label="Distance" required hint='For example "21.1 KM".'>
              <TextInput id="ev-dist" value={form.distance} onChange={(e) => set({ distance: e.target.value })} required maxLength={32} />
            </Field>
            <Field htmlFor="ev-title" label="Title" required>
              <TextInput id="ev-title" value={form.title} onChange={(e) => set({ title: e.target.value })} required maxLength={80} />
            </Field>
            <Field htmlFor="ev-fee" label="Fee (₹)" required>
              <TextInput id="ev-fee" type="number" min={0} step={1} value={form.fee} onChange={(e) => set({ fee: e.target.value })} required />
            </Field>
            <Field htmlFor="ev-cap" label="Capacity" required>
              <TextInput id="ev-cap" type="number" min={1} step={1} value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} required />
            </Field>
            <Field htmlFor="ev-age" label="Minimum age on race day" required>
              <TextInput id="ev-age" type="number" min={0} max={100} step={1} value={form.minAge} onChange={(e) => set({ minAge: e.target.value })} required />
            </Field>
            <Field htmlFor="ev-start" label="Start time" required>
              <TextInput id="ev-start" type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} required />
            </Field>
            <Field htmlFor="ev-cut" label="Cut-off (minutes)" required>
              <TextInput id="ev-cut" type="number" min={1} step={1} value={form.cutoffMinutes} onChange={(e) => set({ cutoffMinutes: e.target.value })} required />
            </Field>
            <Field htmlFor="ev-opens" label="Registration opens (IST)" hint="Leave empty to open as soon as the category is open.">
              <TextInput id="ev-opens" type="datetime-local" value={form.opensAt} onChange={(e) => set({ opensAt: e.target.value })} />
            </Field>
            <Field htmlFor="ev-closes" label="Registration closes (IST)" hint="Leave empty to stay open until paused or full.">
              <TextInput id="ev-closes" type="datetime-local" value={form.closesAt} onChange={(e) => set({ closesAt: e.target.value })} />
            </Field>
            <Field htmlFor="ev-terrain" label="Terrain / Course" hint='e.g. "Rolling valley & hill roads"'>
              <TextInput id="ev-terrain" value={form.terrain} onChange={(e) => set({ terrain: e.target.value })} maxLength={120} />
            </Field>
          </div>
          <RaceLocationFields value={form.location} onChange={(patch) => set({ location: { ...form.location, ...patch } })} />
          <Field
            htmlFor="ev-image"
            label="Fallback image (optional)"
            hint="Shown on the website only while this race has no route map. Once a route is uploaded (Route map button), the map is shown instead. JPEG, PNG or WebP, up to 5 MB. Leave empty to use the default race photo."
          >
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                id="ev-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadCategoryImage(file);
                }}
              />
              {form.imageUrl.trim() ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={form.imageUrl.trim()}
                  alt="Category preview"
                  className="h-14 w-24 shrink-0 rounded-lg border border-charcoal-200 bg-charcoal-50 object-cover"
                />
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuUpload}
                loading={imageUploading}
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 whitespace-nowrap"
              >
                {form.imageUrl.trim() ? "Change fallback image" : "Upload fallback image"}
              </Button>
              {form.imageUrl.trim() ? (
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  icon={LuX}
                  disabled={imageUploading}
                  onClick={() => {
                    set({ imageUrl: "" });
                    setImageError(null);
                  }}
                >
                  Remove
                </Button>
              ) : null}
            </div>
            {imageError ? <p className="mt-1.5 text-xs font-semibold text-[#B91C1C]">{imageError}</p> : null}
          </Field>
          <Field htmlFor="ev-desc" label="Description" hint="Shown on the homepage race category card.">
            <Textarea id="ev-desc" rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} maxLength={500} />
          </Field>
          <Field htmlFor="ev-perk-0" label="Perks (up to 3)" hint="Each filled perk appears as a checkmarked bullet on the homepage race card.">
            <div className="space-y-2">
              {([0, 1, 2] as const).map((idx) => (
                <TextInput
                  key={idx}
                  id={`ev-perk-${idx}`}
                  value={form.perks[idx]}
                  onChange={(e) => {
                    const next: [string, string, string] = [...form.perks] as [string, string, string];
                    next[idx] = e.target.value;
                    set({ perks: next });
                  }}
                  maxLength={140}
                  placeholder={
                    idx === 0
                      ? "Perk 1 — e.g. RFID bib timing chip & live SMS splits"
                      : idx === 1
                        ? "Perk 2 — e.g. Technical dry-fit running jersey"
                        : "Perk 3 — e.g. Commemorative alloy finisher medal"
                  }
                />
              ))}
            </div>
          </Field>
          <div className="flex flex-wrap gap-6">
            <Checkbox checked={form.isTimed} onChange={(e) => set({ isTimed: e.target.checked })}>
              Chip timed
            </Checkbox>
            <Checkbox checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })}>
              Open for registration
            </Checkbox>
          </div>
          <FormActions onCancel={() => setMode("closed")} pending={pending} />
        </form>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Payments ledger
// ------------------------------------------------------------------------------------------------

const METHODS = ["MANUAL", "UPI", "BANK_TRANSFER", "CASH", "CARD", "CHEQUE"];
const EMPTY_PAYMENT = { registrationNumber: "", payerName: "", payerEmail: "", distance: "", amount: "", method: "UPI", referenceCode: "", notes: "" };

export function PaymentsSection({ payments }: { payments: ApiPaymentTransaction[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PAYMENT);
  const [search, setSearch] = useState("");
  const rows = payments.filter((p) => matches(search, p.payerName, p.payerEmail, p.registrationNumber, p.referenceCode, p.status));
  const captured = payments.filter((p) => p.status === "CAPTURED").reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-4">
      <Notice tone="info">
        This is a manual ledger. Changing a status only updates the record here; no money is captured or refunded through a payment gateway.
      </Notice>
      <div className="flex flex-wrap gap-2">
        <Badge tone="neutral">{payments.length} entries</Badge>
        <Badge tone="success">{formatINR(captured)} captured in the entries shown</Badge>
        <Link href="/admin/revenue" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
          Revenue &amp; trends <LuArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <Toolbar search={search} onSearch={setSearch} placeholder="Search payer, registration no., reference...">
        <Button
          type="button"
          size="sm"
          variant="primary"
          icon={LuPlus}
          onClick={() => {
            setForm(EMPTY_PAYMENT);
            setOpen(true);
          }}
        >
          Record payment
        </Button>
      </Toolbar>
      <AdminTable columns={["Payer", "Registration", "Amount", "Method", "Status", "Recorded", "Actions"]} isEmpty={rows.length === 0} empty="No payment entries yet." caption="Payments">
        {rows.map((p) => (
          <tr key={p.id}>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{p.payerName}</p>
              <p className="text-xs text-charcoal-500">{p.payerEmail}</p>
            </td>
            <td className={`${td} text-xs`}>
              {p.registrationNumber || "-"}
              {p.distance ? <br /> : null}
              {p.distance}
            </td>
            <td className={`${td} font-bold`}>{formatINR(p.amount)}</td>
            <td className={`${td} text-xs`}>
              {p.method.replace(/_/g, " ").toLowerCase()}
              {p.referenceCode ? <br /> : null}
              {p.referenceCode}
            </td>
            <td className={td}>
              <StatusBadge status={p.status} />
            </td>
            <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(p.createdAt)}</td>
            <td className={td}>
              <div className="flex flex-wrap gap-2">
                {p.status !== "CAPTURED" && p.status !== "REFUNDED" ? (
                  <Button type="button" size="sm" variant="primary" disabled={pending} onClick={() => run(() => adminUpdatePaymentStatusAction(p.id, "CAPTURED"), "Marked as captured.")}>
                    Mark captured
                  </Button>
                ) : null}
                {p.status === "CAPTURED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() =>
                      confirmRun(
                        `Mark the ${formatINR(p.amount)} payment from ${p.payerName} as refunded? Make sure the money has actually been returned.`,
                        () => adminUpdatePaymentStatusAction(p.id, "REFUNDED"),
                        "Marked as refunded.",
                      )
                    }
                  >
                    Mark refunded
                  </Button>
                ) : null}
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      <Modal open={open} onClose={() => setOpen(false)} title="Record payment" size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () =>
                adminCreatePaymentAction({
                  registrationNumber: form.registrationNumber.trim() || undefined,
                  payerName: form.payerName.trim(),
                  payerEmail: form.payerEmail.trim(),
                  distance: form.distance.trim() || undefined,
                  amount: Number(form.amount),
                  method: form.method,
                  referenceCode: form.referenceCode.trim() || undefined,
                  notes: form.notes.trim() || undefined,
                }),
              "Payment recorded.",
              () => setOpen(false),
            );
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field htmlFor="py-name" label="Payer name" required>
              <TextInput id="py-name" value={form.payerName} onChange={(e) => setForm({ ...form, payerName: e.target.value })} required maxLength={120} />
            </Field>
            <Field htmlFor="py-email" label="Payer email" required>
              <TextInput id="py-email" type="email" value={form.payerEmail} onChange={(e) => setForm({ ...form, payerEmail: e.target.value })} required maxLength={160} />
            </Field>
            <Field htmlFor="py-reg" label="Registration number">
              <TextInput id="py-reg" value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} maxLength={64} />
            </Field>
            <Field htmlFor="py-dist" label="Category">
              <TextInput id="py-dist" value={form.distance} onChange={(e) => setForm({ ...form, distance: e.target.value })} maxLength={32} placeholder="e.g. 21.1 KM" />
            </Field>
            <Field htmlFor="py-amt" label="Amount (₹)" required>
              <TextInput id="py-amt" type="number" min={1} step={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            </Field>
            <Field htmlFor="py-method" label="Method" required>
              <Select id="py-method" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m.replace(/_/g, " ").toLowerCase()}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field htmlFor="py-ref" label="Reference (UTR, cheque no., receipt no.)">
            <TextInput id="py-ref" value={form.referenceCode} onChange={(e) => setForm({ ...form, referenceCode: e.target.value })} maxLength={80} />
          </Field>
          <Field htmlFor="py-notes" label="Notes">
            <Textarea id="py-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={300} />
          </Field>
          <FormActions onCancel={() => setOpen(false)} submitLabel="Record payment" pending={pending} />
        </form>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Users and roles
// ------------------------------------------------------------------------------------------------

const ROLE_LABEL: Record<string, string> = {
  RUNNER: "Runner",
  VOLUNTEER: "Volunteer",
  INFLUENCER: "Influencer",
  TEAM_CAPTAIN: "Team captain",
  CORPORATE_MANAGER: "Corporate manager",
  SCHOOL_COORDINATOR: "School coordinator",
  SPONSOR: "Sponsor",
  VENDOR: "Vendor",
  TOURISM_PARTNER: "Tourism partner",
  SUPER_ADMIN: "Super admin",
};
const roleName = (r: string | null) => (r ? (ROLE_LABEL[r] ?? r) : "No role yet");

const CREATABLE_ROLES = [
  "RUNNER",
  "VOLUNTEER",
  "INFLUENCER",
  "TEAM_CAPTAIN",
  "CORPORATE_MANAGER",
  "SCHOOL_COORDINATOR",
  "SPONSOR",
  "VENDOR",
  "TOURISM_PARTNER",
] as const;

type CreateUserForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  role: string;
  designation: string;
};

const EMPTY_CREATE_USER: CreateUserForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  password: "",
  role: "RUNNER",
  designation: "Operations Admin",
};

type EditUserForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: string;
  status: string;
};

export function UsersSection({ users, currentUserId }: { users: ApiAdminUser[]; currentUserId: string }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserForm>(EMPTY_CREATE_USER);
  const [editing, setEditing] = useState<ApiAdminUser | null>(null);
  const [editForm, setEditForm] = useState<EditUserForm>({ firstName: "", lastName: "", email: "", phone: "", role: "", status: "ACTIVE" });

  const roles = useMemo(() => {
    const keys = Array.from(new Set(users.map((u) => u.role ?? "NONE")));
    return keys.sort((a, b) => (a === "NONE" ? 1 : b === "NONE" ? -1 : roleName(a).localeCompare(roleName(b))));
  }, [users]);

  const rows = useMemo(() => {
    const filtered = users.filter(
      (u) => (role === "ALL" || (u.role ?? "NONE") === role) && matches(search, u.firstName, u.lastName, u.email, u.phone, roleName(u.role)),
    );
    return [...filtered].sort((a, b) => {
      const roleCmp = roleName(a.role).localeCompare(roleName(b.role));
      if (roleCmp !== 0) return roleCmp;
      return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
    });
  }, [users, role, search]);

  const openEdit = (u: ApiAdminUser) => {
    setEditing(u);
    setEditForm({
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email ?? "",
      phone: u.phone ?? "",
      role: u.role ?? "",
      status: u.status,
    });
  };

  return (
    <div className="space-y-4">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search name, email, mobile, role...">
        <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={() => { setCreateForm(EMPTY_CREATE_USER); setCreateOpen(true); }}>
          Add user
        </Button>
      </Toolbar>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by role">
        <ChoiceChip selected={role === "ALL"} onClick={() => setRole("ALL")}>
          All ({users.length})
        </ChoiceChip>
        {roles.map((r) => (
          <ChoiceChip key={r} selected={role === r} onClick={() => setRole(r)}>
            {r === "NONE" ? "No role yet" : roleName(r)} ({users.filter((u) => (u.role ?? "NONE") === r).length})
          </ChoiceChip>
        ))}
      </div>

      <AdminTable columns={["User", "Role", "Status", "Joined", "Actions"]} isEmpty={rows.length === 0} empty="No users match." caption="Users">
        {rows.map((u) => {
          const name = `${u.firstName} ${u.lastName}`.trim();
          const next = u.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
          const locked = u.role === "SUPER_ADMIN" || u.id === currentUserId;
          return (
            <tr key={u.id}>
              <td className={td}>
                <PersonCell name={name} src={u.avatarUrl}>
                  <p className="font-semibold text-charcoal-900">
                    {name}
                    {u.id === currentUserId ? <span className="font-normal text-charcoal-500"> (you)</span> : null}
                  </p>
                  <p className="text-xs text-charcoal-500">
                    {u.email ?? "-"} | {u.phone || "-"}
                  </p>
                </PersonCell>
              </td>
              <td className={td}>
                <Badge tone={u.role === "SUPER_ADMIN" ? "brand" : "neutral"}>{roleName(u.role)}</Badge>
              </td>
              <td className={td}>
                <StatusBadge status={u.status} />
              </td>
              <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(u.createdAt)}</td>
              <td className={td}>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => openEdit(u)}>
                    Edit
                  </Button>
                  {locked ? null : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          confirmRun(
                            next === "SUSPENDED" ? `Suspend ${name}? They will be signed out and cannot sign in until reactivated.` : `Reactivate ${name}?`,
                            () => adminSetUserStatusAction(u.id, next),
                            next === "SUSPENDED" ? `${name} suspended.` : `${name} reactivated.`,
                          )
                        }
                      >
                        {u.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          confirmRun(
                            `Permanently delete ${name} (${u.email})? This removes their account and role profile.`,
                            () => adminDeleteUserAction(u.id),
                            `${name} deleted.`,
                          )
                        }
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create user">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () =>
                adminCreateUserAction({
                  firstName: createForm.firstName.trim(),
                  lastName: createForm.lastName.trim(),
                  email: createForm.email.trim(),
                  phone: createForm.phone.trim() || undefined,
                  password: createForm.password,
                  role: createForm.role || undefined,
                  designation: createForm.role === "SUPER_ADMIN" ? createForm.designation.trim() || undefined : undefined,
                }),
              "User created.",
              () => setCreateOpen(false),
            );
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="usr-c-fn" label="First name" required>
              <TextInput id="usr-c-fn" value={createForm.firstName} onChange={(e) => setCreateForm((f) => ({ ...f, firstName: e.target.value }))} required maxLength={64} />
            </Field>
            <Field htmlFor="usr-c-ln" label="Last name" required>
              <TextInput id="usr-c-ln" value={createForm.lastName} onChange={(e) => setCreateForm((f) => ({ ...f, lastName: e.target.value }))} required maxLength={64} />
            </Field>
          </div>
          <Field htmlFor="usr-c-em" label="Email" required>
            <TextInput id="usr-c-em" type="email" value={createForm.email} onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))} required maxLength={128} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="usr-c-ph" label="Mobile (10 digits)">
              <TextInput id="usr-c-ph" value={createForm.phone} onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))} placeholder="9876543210" />
            </Field>
            <Field htmlFor="usr-c-pw" label="Password (min 8 chars)" required>
              <TextInput id="usr-c-pw" type="password" minLength={8} value={createForm.password} onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))} required />
            </Field>
          </div>
          <Field htmlFor="usr-c-role" label="Role">
            <Select id="usr-c-role" value={createForm.role} onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}>
              {CREATABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleName(r)}
                </option>
              ))}
            </Select>
          </Field>
          {createForm.role === "SUPER_ADMIN" ? (
            <Field htmlFor="usr-c-desig" label="Admin designation">
              <TextInput id="usr-c-desig" value={createForm.designation} onChange={(e) => setCreateForm((f) => ({ ...f, designation: e.target.value }))} />
            </Field>
          ) : null}
          <FormActions onCancel={() => setCreateOpen(false)} submitLabel="Create user" pending={pending} />
        </form>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Edit ${editing.firstName} ${editing.lastName}` : "Edit user"}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editing) return;
            const locked = editing.role === "SUPER_ADMIN" || editing.id === currentUserId;
            run(
              () =>
                adminUpdateUserAction(editing.id, {
                  firstName: editForm.firstName.trim(),
                  lastName: editForm.lastName.trim(),
                  email: editForm.email.trim(),
                  phone: editForm.phone.trim(),
                  ...(locked ? {} : { role: editForm.role || undefined, status: editForm.status }),
                }),
              "User updated.",
              () => setEditing(null),
            );
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="usr-e-fn" label="First name" required>
              <TextInput id="usr-e-fn" value={editForm.firstName} onChange={(e) => setEditForm((f) => ({ ...f, firstName: e.target.value }))} required maxLength={64} />
            </Field>
            <Field htmlFor="usr-e-ln" label="Last name" required>
              <TextInput id="usr-e-ln" value={editForm.lastName} onChange={(e) => setEditForm((f) => ({ ...f, lastName: e.target.value }))} required maxLength={64} />
            </Field>
          </div>
          <Field htmlFor="usr-e-em" label="Email" required>
            <TextInput id="usr-e-em" type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} required maxLength={128} />
          </Field>
          <Field htmlFor="usr-e-ph" label="Mobile">
            <TextInput id="usr-e-ph" value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} />
          </Field>
          {editing && editing.role !== "SUPER_ADMIN" && editing.id !== currentUserId ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field htmlFor="usr-e-role" label="Role">
                <Select id="usr-e-role" value={editForm.role} onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}>
                  {CREATABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {roleName(r)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field htmlFor="usr-e-status" label="Status">
                <Select id="usr-e-status" value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}>
                  <option value="ACTIVE">Active</option>
                  <option value="PENDING_ONBOARDING">Pending onboarding</option>
                  <option value="PENDING_APPROVAL">Pending approval</option>
                  <option value="SUSPENDED">Suspended</option>
                </Select>
              </Field>
            </div>
          ) : null}
          <FormActions onCancel={() => setEditing(null)} submitLabel="Save changes" pending={pending} />
        </form>
      </Modal>
    </div>
  );
}

export function RolesSection({ users }: { users: ApiAdminUser[] }) {
  const counts = useMemo(() => {
    const map = new Map<string, { total: number; active: number; pending: number; suspended: number }>();
    for (const u of users) {
      const key = u.role ?? "NONE";
      const c = map.get(key) ?? { total: 0, active: 0, pending: 0, suspended: 0 };
      c.total += 1;
      if (u.status === "ACTIVE") c.active += 1;
      else if (u.status === "SUSPENDED") c.suspended += 1;
      else c.pending += 1;
      map.set(key, c);
    }
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [users]);

  return (
    <AdminTable columns={["Role", "Accounts", "Active", "Pending", "Suspended"]} isEmpty={counts.length === 0} empty="No accounts yet." caption="Accounts by role">
      {counts.map(([role, c]) => (
        <tr key={role}>
          <td className={`${td} font-semibold text-charcoal-900`}>{role === "NONE" ? "No role yet" : roleName(role)}</td>
          <td className={td}>{c.total}</td>
          <td className={td}>{c.active}</td>
          <td className={td}>{c.pending}</td>
          <td className={td}>{c.suspended}</td>
        </tr>
      ))}
    </AdminTable>
  );
}

// ------------------------------------------------------------------------------------------------
// Permissions, audit log, settings
// ------------------------------------------------------------------------------------------------

const PERMISSION_FLAGS = [
  ["canManageRunners", "Runners"],
  ["canAllotBibs", "Bibs"],
  ["canManageVolunteers", "Volunteers"],
  ["canManageInfluencers", "Influencers"],
  ["canManageGroups", "Groups"],
  ["canManagePartners", "Partners"],
  ["canManageIncidents", "Incidents"],
] as const;

export function PermissionsSection({ permissions }: { permissions: ApiAdminPermissionProfile[] }) {
  const { run, pending } = useAdminAction();
  return (
    <div className="space-y-4">
      <Notice tone="warning">
        These flags are recorded per admin but are not enforced yet: every Organizer and Super Admin can currently use the whole console.
      </Notice>
      <AdminTable columns={["Admin", ...PERMISSION_FLAGS.map(([, l]) => l)]} isEmpty={permissions.length === 0} empty="No admin profiles yet." caption="Admin permissions">
        {permissions.map((ap) => (
          <tr key={ap.id}>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">
                {ap.user.firstName} {ap.user.lastName}
              </p>
              <p className="text-xs text-charcoal-500">
                {ap.user.email} | {ap.designation}
              </p>
            </td>
            {PERMISSION_FLAGS.map(([flag, label]) => (
              <td key={flag} className={td}>
                <ChoiceChip
                  selected={ap[flag]}
                  disabled={pending}
                  onClick={() => run(() => adminUpdatePermissionAction(ap.id, { [flag]: !ap[flag] }), `${label} ${ap[flag] ? "turned off" : "turned on"} for ${ap.user.firstName}.`)}
                  className="h-9 px-3 text-xs"
                >
                  {ap[flag] ? "On" : "Off"}
                </ChoiceChip>
              </td>
            ))}
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}

export function AuditLogSection({ auditLogs }: { auditLogs: ApiAuditLog[] }) {
  const [search, setSearch] = useState("");
  const rows = auditLogs.filter((l) => matches(search, l.action, l.summary, l.actorEmail, l.targetType));
  return (
    <div className="space-y-4">
      <Toolbar search={search} onSearch={setSearch} placeholder="Search action, person, summary..." />
      <AdminTable columns={["When", "Who", "Action", "What changed"]} isEmpty={rows.length === 0} empty="No audit entries yet." caption="Audit log">
        {rows.map((l) => (
          <tr key={l.id}>
            <td className={`${td} whitespace-nowrap text-xs text-charcoal-600`}>{formatDateTime(l.createdAt)}</td>
            <td className={`${td} text-xs`}>
              {l.actorEmail}
              <br />
              <span className="text-charcoal-500">{roleName(l.actorRole)}</span>
            </td>
            <td className={td}>
              <Badge tone="neutral">{l.action.replace(/_/g, " ").toLowerCase()}</Badge>
            </td>
            <td className={`${td} text-sm text-charcoal-800`}>{l.summary}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}

const EMPTY_SETTING = { key: "", value: "", category: "GENERAL", description: "" };

export function SettingsSection({ settings }: { settings: ApiPlatformSetting[] }) {
  const { run, pending, showError } = useAdminAction();
  const [mode, setMode] = useState<"closed" | "add" | "edit">("closed");
  const [form, setForm] = useState(EMPTY_SETTING);

  return (
    <div className="space-y-4">
      <Notice tone="info">
        Runners see <code>event_name</code>, <code>expo_venue</code>, <code>expo_day</code>, and <code>bib_print_cutoff_date</code>. Before{" "}
        <code>bib_print_cutoff_date</code> (YYYY-MM-DD), runners can edit their bib name and race category; after it, those edits are locked for printing.
      </Notice>
      <Toolbar>
        <Button
          type="button"
          size="sm"
          variant="primary"
          icon={LuPlus}
          onClick={() => {
            setForm(EMPTY_SETTING);
            setMode("add");
          }}
        >
          Add setting
        </Button>
      </Toolbar>
      <Panel title={`Settings (${settings.length})`}>
        {settings.length === 0 ? (
          <EmptyRow>No settings yet.</EmptyRow>
        ) : (
          <ul className="divide-y divide-charcoal-100">
            {settings.map((st) => (
              <li key={st.key} className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{st.key}</span>
                    <Badge tone="neutral">{st.category.toLowerCase()}</Badge>
                  </div>
                  <p className="mt-1 break-words text-sm font-semibold text-charcoal-900">{st.value}</p>
                  {st.description ? <p className="text-xs text-charcoal-500">{st.description}</p> : null}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setForm({ key: st.key, value: st.value, category: st.category, description: st.description ?? "" });
                    setMode("edit");
                  }}
                >
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal open={mode !== "closed"} onClose={() => setMode("closed")} title={mode === "edit" ? `Edit ${form.key}` : "Add setting"}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const key = form.key.trim();
            // Saving is an upsert by key: adding must not overwrite an existing setting.
            if (mode === "add" && settings.some((s) => s.key === key)) {
              showError(`The setting "${key}" already exists. Edit it instead.`);
              return;
            }
            run(() => adminUpsertSettingAction({ ...form, key, value: form.value.trim(), description: form.description.trim() }), `${key} saved.`, () => setMode("closed"));
          }}
          className="space-y-3"
        >
          <Field htmlFor="st-key" label="Key" required hint={mode === "edit" ? "The key cannot be changed." : "Lowercase letters, numbers and underscores."}>
            <TextInput id="st-key" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} required readOnly={mode === "edit"} pattern="[a-z0-9_]+" maxLength={80} />
          </Field>
          <Field htmlFor="st-val" label="Value" required>
            <TextInput id="st-val" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required maxLength={500} />
          </Field>
          <Field htmlFor="st-cat" label="Category">
            <TextInput id="st-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value.toUpperCase() })} maxLength={40} />
          </Field>
          <Field htmlFor="st-desc" label="Description">
            <TextInput id="st-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={200} />
          </Field>
          <FormActions onCancel={() => setMode("closed")} pending={pending} />
        </form>
      </Modal>
    </div>
  );
}
