"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuBadgeCheck, LuFileUp, LuMapPin, LuSend, LuTrash2 } from "react-icons/lu";
import {
  removeTourismDocumentAction,
  requestTourismVerificationAction,
  tourismDocumentChangedAction,
  updateTourismPartnerDetailsAction,
} from "@/app/actions/tourism";
import { Badge, Button, Card, Checkbox, Field, Notice, Select, TextInput } from "@/components/ui";
import type { ApiTourismPartnerDetails } from "@/lib/api";
import { AMENITIES, PARTNER_DOC_TYPES, docTypeLabel, formatInstant } from "@/lib/tourismPackages";

const STATE: Record<ApiTourismPartnerDetails["verification"]["state"], { label: string; tone: "success" | "warning" | "error" | "neutral" }> = {
  VERIFIED: { label: "Verified", tone: "success" },
  REQUESTED: { label: "Waiting for the organisers", tone: "warning" },
  NEEDS_CHANGES: { label: "Changes needed", tone: "error" },
  NOT_REQUESTED: { label: "Not verified yet", tone: "neutral" },
};

/** "25.0302, 85.4207" (as copied from Google Maps) -> [lat, lng]. */
function parsePair(text: string): [number, number] | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Tourism partner settings beyond the application form: "Get verified" (upload business documents that the
 * organisers check, for faster approval and a Verified badge), the map pin and the property's amenities.
 */
export function TourismPartnerSettings({ initial }: { initial: ApiTourismPartnerDetails }) {
  const router = useRouter();
  const [details, setDetails] = useState(initial);
  const v = details.verification;
  const st = STATE[v.state];

  // ---- documents
  const [docType, setDocType] = useState("GST");
  const fileRef = useRef<HTMLInputElement>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [docMsg, setDocMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setDocMsg({ tone: "error", text: "Choose a PDF, JPEG or PNG file first." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDocMsg({ tone: "error", text: "The file must be 5 MB or smaller." });
      return;
    }
    setDocBusy(true);
    setDocMsg(null);
    const form = new FormData();
    form.set("file", file);
    try {
      const res = await fetch(`/api/tourism/partner/documents?type=${encodeURIComponent(docType)}`, { method: "POST", body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDocMsg({ tone: "error", text: body?.error ?? "We could not upload this file." });
      } else {
        setDetails(body as ApiTourismPartnerDetails);
        setDocMsg({ tone: "success", text: `${docTypeLabel(docType)} uploaded.` });
        if (fileRef.current) fileRef.current.value = "";
        await tourismDocumentChangedAction();
        router.refresh();
      }
    } catch {
      setDocMsg({ tone: "error", text: "We could not upload this file. Check your connection." });
    }
    setDocBusy(false);
  };

  const remove = async (id: string) => {
    setDocBusy(true);
    setDocMsg(null);
    const res = await removeTourismDocumentAction(id);
    setDocBusy(false);
    if (!res.success || !res.data) setDocMsg({ tone: "error", text: res.error ?? "We could not remove this document." });
    else setDetails(res.data);
  };

  const requestCheck = async () => {
    setDocBusy(true);
    setDocMsg(null);
    const res = await requestTourismVerificationAction();
    setDocBusy(false);
    if (!res.success || !res.data) setDocMsg({ tone: "error", text: res.error ?? "We could not send the request." });
    else {
      setDetails(res.data);
      setDocMsg({ tone: "success", text: "Sent. The organisers will check your documents and you will be notified." });
    }
  };

  // ---- location and amenities
  const [lat, setLat] = useState(details.latitude?.toString() ?? "");
  const [lng, setLng] = useState(details.longitude?.toString() ?? "");
  const [amenities, setAmenities] = useState<string[]>(details.amenities);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const onLatChange = (value: string) => {
    const pair = parsePair(value);
    if (pair) {
      setLat(String(pair[0]));
      setLng(String(pair[1]));
    } else setLat(value);
  };

  const save = async () => {
    setSaveMsg(null);
    const hasLat = lat.trim() !== "";
    const hasLng = lng.trim() !== "";
    if (hasLat !== hasLng) {
      setSaveMsg({ tone: "error", text: "Enter both latitude and longitude, or leave both empty." });
      return;
    }
    const la = hasLat ? Number(lat) : null;
    const lo = hasLng ? Number(lng) : null;
    if ((la != null && Number.isNaN(la)) || (lo != null && Number.isNaN(lo))) {
      setSaveMsg({ tone: "error", text: "Latitude and longitude must be numbers, e.g. 25.0302 and 85.4207." });
      return;
    }
    setSaveBusy(true);
    const res = await updateTourismPartnerDetailsAction({ amenities, latitude: la, longitude: lo });
    setSaveBusy(false);
    if (!res.success || !res.data) setSaveMsg({ tone: "error", text: res.error ?? "We could not save your details." });
    else {
      setDetails(res.data);
      setSaveMsg({
        tone: "success",
        text: res.data.distanceKm != null ? `Saved. Guests will see you about ${res.data.distanceKm} km from the start line.` : "Saved.",
      });
      router.refresh();
    }
  };

  return (
    <div className="space-y-6">
      <Card id="verify">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <LuBadgeCheck className="h-5 w-5 text-emerald-600" aria-hidden /> Get verified for faster approval
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-charcoal-600">
              Upload your business documents (GST certificate, trade licence, hotel registration, owner ID). The organisers check them privately; once
              verified, guests see a &quot;Verified business&quot; badge on your listings, and your applications and packages are approved faster.
            </p>
          </div>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>

        {v.state === "NEEDS_CHANGES" && v.note ? (
          <Notice tone="error" title="What the organisers asked for" className="mt-4">
            {v.note}
          </Notice>
        ) : null}
        {v.state === "VERIFIED" ? (
          <Notice tone="success" className="mt-4">
            Verified on {formatInstant(v.verifiedAt)}. Uploading a new document sends it for a fresh check.
          </Notice>
        ) : null}

        <h3 className="mt-5 text-sm font-bold">Your documents</h3>
        {v.documents.length ? (
          <ul className="mt-2 divide-y divide-charcoal-100 rounded-btn border border-charcoal-200">
            {v.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">{docTypeLabel(d.docType)}</span>
                  <span className="ml-2 text-xs text-charcoal-500">
                    {d.contentType === "application/pdf" ? "PDF" : "Image"} · uploaded {formatInstant(d.uploadedAt)}
                  </span>
                </span>
                {v.state !== "VERIFIED" ? (
                  <Button size="sm" variant="tertiary" icon={LuTrash2} onClick={() => remove(d.id)} disabled={docBusy} aria-label={`Remove ${docTypeLabel(d.docType)}`}>
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-charcoal-500">No documents yet.</p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-[220px_1fr_auto] sm:items-end">
          <Field label="Document type" htmlFor="doc-type">
            <Select id="doc-type" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {PARTNER_DOC_TYPES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="File (PDF, JPEG or PNG, up to 5 MB)" htmlFor="doc-file">
            <input
              id="doc-file"
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="block w-full rounded-btn border border-charcoal-200 bg-white p-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-charcoal-100 file:px-3 file:py-1 file:text-sm file:font-semibold"
            />
          </Field>
          <Button size="md" icon={LuFileUp} onClick={upload} loading={docBusy}>
            Upload
          </Button>
        </div>

        {docMsg ? (
          <Notice tone={docMsg.tone} className="mt-3">
            {docMsg.text}
          </Notice>
        ) : null}

        {v.state === "NOT_REQUESTED" || v.state === "NEEDS_CHANGES" ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="md" variant="secondary" icon={LuSend} onClick={requestCheck} disabled={docBusy || !v.documents.length}>
              Ask the organisers to verify
            </Button>
            {!v.documents.length ? <span className="text-xs text-charcoal-500">Upload at least one document first.</span> : null}
          </div>
        ) : null}
        {v.state === "REQUESTED" ? <p className="mt-4 text-sm text-charcoal-600">Sent on {formatInstant(v.requestedAt)}. You will be notified when it is checked.</p> : null}
      </Card>

      <Card id="location">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <LuMapPin className="h-5 w-5 text-brand-red" aria-hidden /> Map location and amenities
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-charcoal-600">
          Your pin puts you on the Tourism page map and shows guests your distance from the start line. In Google Maps, right-click your property and
          click the numbers at the top to copy them, then paste them into Latitude.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Latitude" htmlFor="loc-lat" hint="About 25.0 for Rajgir. You can paste both numbers, e.g. 25.0302, 85.4207, here.">
            <TextInput id="loc-lat" inputMode="decimal" value={lat} onChange={(e) => onLatChange(e.target.value)} placeholder="25.0302" />
          </Field>
          <Field label="Longitude" htmlFor="loc-lng" hint="About 85.4 for Rajgir.">
            <TextInput id="loc-lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="85.4207" />
          </Field>
        </div>
        {details.distanceKm != null ? (
          <p className="mt-2 text-sm text-charcoal-600">Currently shown as about {details.distanceKm} km from the start line (straight line).</p>
        ) : null}

        <fieldset className="mt-5">
          <legend className="text-sm font-bold">Property amenities</legend>
          <p className="text-xs text-charcoal-500">Guests filter on these. Room-specific facilities can also be set on each package.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {AMENITIES.map((a) => (
              <Checkbox
                key={a.value}
                id={`amenity-${a.value}`}
                checked={amenities.includes(a.value)}
                onChange={(e) => setAmenities((prev) => (e.target.checked ? [...prev, a.value] : prev.filter((x) => x !== a.value)))}
              >
                {a.label}
              </Checkbox>
            ))}
          </div>
        </fieldset>

        {saveMsg ? (
          <Notice tone={saveMsg.tone} className="mt-3">
            {saveMsg.text}
          </Notice>
        ) : null}
        <Button size="md" className="mt-4" onClick={save} loading={saveBusy}>
          Save location and amenities
        </Button>
      </Card>
    </div>
  );
}
