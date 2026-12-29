"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuDroplets, LuTrash2, LuUpload } from "react-icons/lu";
import { deleteRaceRouteAction, loadRaceRouteAction, saveRaceRouteAction } from "@/app/actions/raceRoutes";
import { Badge, Button, Modal, Notice, Select, TextInput } from "@/components/ui";
import {
  POINT_META,
  ROUTE_KIND_LABEL,
  ROUTE_POINT_TYPES,
  fitForUpload,
  formatKm,
  haversine,
  officialKm,
  parseGpx,
  pathLength,
  suggestedPoints,
  type ApiRaceRoute,
  type ApiRoutePoint,
  type LatLng,
  type RoutePointType,
} from "@/lib/raceRoute";
import { RouteMap } from "./RouteMap";

type DraftPoint = { id: string; type: RoutePointType; name: string; lat: number; lng: number; km: number | null };

const newId = () => `new-${Math.random().toString(36).slice(2, 10)}`;
const MAX_GPX_BYTES = 10 * 1024 * 1024;

/**
 * Admin: the course map of one race category. Upload the GPX route (from Strava, Garmin, Google My Maps or any route
 * planner), then add water, medical and other points by clicking the map, importing them from the file or adding
 * them every few km. Nothing changes on the website until Save.
 */
type EditorCategory = { id: string; distance: string; title: string; imageUrl?: string | null };

export function RouteEditor({ category, onClose }: { category: EditorCategory | null; onClose: () => void }) {
  // Keyed by category so each race opens with fresh state.
  return category ? <RouteEditorDialog key={category.id} category={category} onClose={onClose} /> : null;
}

function RouteEditorDialog({ category, onClose }: { category: EditorCategory; onClose: () => void }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<ApiRaceRoute | null>(null);
  const [draftPath, setDraftPath] = useState<LatLng[] | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [points, setPoints] = useState<DraftPoint[]>([]);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [clickType, setClickType] = useState<RoutePointType>("WATER");
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void loadRaceRouteAction(category.id).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSaved(res.data);
      setPoints(res.data.points.map((p) => ({ ...p })));
    });
    return () => {
      cancelled = true;
    };
  }, [category.id]);

  const path = draftPath ?? saved?.path ?? null;
  const mappedKm = path ? pathLength(path) / 1000 : null;
  const official = officialKm(category.distance);
  const mapPoints: ApiRoutePoint[] = useMemo(() => points.map((p) => ({ ...p, km: p.km ?? 0 })), [points]);

  const edit = (fn: (ps: DraftPoint[]) => DraftPoint[]) => {
    setPoints(fn);
    setDirty(true);
    setNotice(null);
  };

  const onFile = async (file: File) => {
    setError(null);
    setNotice(null);
    if (file.size > MAX_GPX_BYTES) {
      setError("The file is larger than 10 MB. Export only the course track.");
      return;
    }
    try {
      const gpx = parseGpx(await file.text());
      const fitted = fitForUpload(gpx.path);
      const km = pathLength(fitted) / 1000;
      if (km < 0.5) throw new Error("The route in this file is shorter than 500 m. Check that you chose the right file.");
      setDraftPath(fitted);
      setFileName(file.name.slice(0, 160));
      setDirty(true);
      const imported = gpx.waypoints.map((w) => ({ id: newId(), ...w, km: null }));
      if (imported.length) edit((ps) => [...ps, ...imported]);
      const off = official ? Math.abs(km - official) / official : 0;
      setNotice(
        `Loaded ${file.name}: ${formatKm(km)} with ${fitted.length} map points${imported.length ? ` and ${imported.length} named point${imported.length === 1 ? "" : "s"} from the file` : ""}.` +
          (off > 0.1 ? ` This is ${Math.round(off * 100)}% away from the official ${formatKm(official!, 3)}. Check it is the right race.` : "") +
          " Press Save to publish it.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file could not be read.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const addSuggested = () => {
    if (!path) return;
    const kind = draftPath ? null : (saved?.kind ?? null);
    // Out-and-back is worked out by the API on save; for a new file, guess from start/finish distance.
    const guessKind = kind ?? (haversine(path[0], path[path.length - 1]) < 300 ? "OUT_AND_BACK" : "POINT_TO_POINT");
    const near = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversine([a.lat, a.lng], [b.lat, b.lng]) < 60;
    const fresh = suggestedPoints(path, guessKind).filter((s) => !points.some((p) => p.type === s.type && near(p, s)));
    if (!fresh.length) {
      setNotice("Water and medical points are already in place every 2.5 km and 5 km.");
      return;
    }
    edit((ps) => [...ps, ...fresh.map((s) => ({ id: newId(), ...s, km: null }))]);
    setNotice(`Added ${fresh.length} suggested point${fresh.length === 1 ? "" : "s"}. Rename or delete any you don't need, then Save.`);
  };

  const save = async () => {
    if (!path) return;
    setSaving(true);
    setError(null);
    const res = await saveRaceRouteAction(category.id, {
      ...(draftPath ? { path: draftPath, fileName: fileName ?? undefined } : {}),
      points: points.map((p) => ({ ...(p.id.startsWith("new-") ? {} : { id: p.id }), type: p.type, name: p.name.trim(), lat: p.lat, lng: p.lng })),
      version: saved?.updatedAt ?? null,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setSaved(res.data);
    setPoints(res.data.points.map((p) => ({ ...p })));
    setDraftPath(null);
    setFileName(null);
    setDirty(false);
    setNotice("Saved. The route map is live on the website.");
    router.refresh();
  };

  const remove = () => {
    setConfirmRemoveOpen(true);
  };

  const confirmRemove = async () => {
    setConfirmRemoveOpen(false);
    setSaving(true);
    const res = await deleteRaceRouteAction(category.id);
    setSaving(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setSaved((s) => (s ? { ...s, path: null, points: [], distanceM: null, kind: null, googleMapsUrl: null, fileName: null, updatedAt: new Date().toISOString() } : s));
    setPoints([]);
    setDraftPath(null);
    setDirty(false);
    setNotice("Route removed. The website now shows the fallback image for this race.");
    router.refresh();
  };

  const close = () => {
    if (dirty) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  };

  return (
    <>
    <Modal open onClose={close} title={`Route map: ${category.title} (${category.distance})`} size="xl">
      {loading ? (
        <p className="py-10 text-center text-sm text-charcoal-500">Loading the route…</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".gpx,application/gpx+xml,application/xml,text/xml"
              className="sr-only"
              aria-label="Choose a GPX file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
              }}
            />
            <Button type="button" size="sm" variant="primary" icon={LuUpload} onClick={() => fileRef.current?.click()} disabled={saving}>
              {path ? "Replace GPX file" : "Upload GPX file"}
            </Button>
            <Button type="button" size="sm" variant="secondary" icon={LuDroplets} onClick={addSuggested} disabled={!path || saving}>
              Add water & medical every 2.5 / 5 km
            </Button>
            {saved?.path ? (
              <Button type="button" size="sm" variant="tertiary" icon={LuTrash2} onClick={remove} disabled={saving}>
                Remove route
              </Button>
            ) : null}
            <span className="ml-auto flex flex-wrap gap-1.5">
              {path ? <Badge tone={draftPath ? "warning" : "success"}>{draftPath ? "New file, not saved" : "Live on website"}</Badge> : <Badge tone="neutral">No route: fallback image shown</Badge>}
            </span>
          </div>

          {error ? <Notice tone="error" title="Not saved">{error}</Notice> : null}
          {notice ? <Notice tone="info">{notice}</Notice> : null}

          {path ? (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div className="rounded-lg bg-charcoal-50 p-2.5">
                  <dt className="text-xs text-charcoal-500">Official distance</dt>
                  <dd className="font-bold text-charcoal-900">{official ? formatKm(official, 3) : category.distance}</dd>
                </div>
                <div className="rounded-lg bg-charcoal-50 p-2.5">
                  <dt className="text-xs text-charcoal-500">Mapped distance</dt>
                  <dd className="font-bold text-charcoal-900">{mappedKm ? formatKm(mappedKm) : "—"}</dd>
                </div>
                <div className="rounded-lg bg-charcoal-50 p-2.5">
                  <dt className="text-xs text-charcoal-500">Course</dt>
                  <dd className="font-bold text-charcoal-900">{!draftPath && saved?.kind ? ROUTE_KIND_LABEL[saved.kind] : "Worked out on save"}</dd>
                </div>
                <div className="rounded-lg bg-charcoal-50 p-2.5">
                  <dt className="text-xs text-charcoal-500">File</dt>
                  <dd className="truncate font-semibold text-charcoal-900" title={fileName ?? saved?.fileName ?? ""}>
                    {fileName ?? saved?.fileName ?? "—"}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2 text-xs text-charcoal-600">
                <span>Click the map to add a</span>
                <Select aria-label="Type of point to add by clicking the map" value={clickType} onChange={(e) => setClickType(e.target.value as RoutePointType)} className="!w-auto !py-1 text-xs">
                  {ROUTE_POINT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {POINT_META[t].label}
                    </option>
                  ))}
                </Select>
                <span>point there. Points must be within 1 km of the course.</span>
              </div>

              <RouteMap
                path={path}
                points={mapPoints}
                runner={false}
                label={`Route editor map for ${category.distance}`}
                className="h-[380px]"
                selectedPointId={selected}
                onPointClick={setSelected}
                onMapClick={(lat, lng) => {
                  const id = newId();
                  edit((ps) => [...ps, { id, type: clickType, name: POINT_META[clickType].label, lat, lng, km: null }]);
                  setSelected(id);
                }}
              />

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-charcoal-900">Points on the course ({points.length})</h3>
                  {points.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      icon={LuTrash2}
                      onClick={() => {
                        setSelected(null);
                        edit(() => []);
                      }}
                    >
                      Clear all
                    </Button>
                  ) : null}
                </div>
                {points.length === 0 ? (
                  <p className="text-sm text-charcoal-500">No points yet. Click the map, use “Add water & medical”, or upload a GPX file with waypoints.</p>
                ) : (
                  <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {points.map((p) => (
                      <li
                        key={p.id}
                        className={`flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 ${selected === p.id ? "border-brand-red bg-brand-red-light/40" : "border-charcoal-200"}`}
                        onFocus={() => setSelected(p.id)}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: POINT_META[p.type].color }} aria-hidden>
                          {POINT_META[p.type].glyph}
                        </span>
                        <Select
                          aria-label="Point type"
                          value={p.type}
                          onChange={(e) => edit((ps) => ps.map((x) => (x.id === p.id ? { ...x, type: e.target.value as RoutePointType } : x)))}
                          className="!w-auto !py-1 text-xs"
                        >
                          {ROUTE_POINT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {POINT_META[t].label}
                            </option>
                          ))}
                        </Select>
                        <TextInput
                          aria-label="Point name"
                          value={p.name}
                          maxLength={80}
                          onChange={(e) => edit((ps) => ps.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                          className="!py-1 min-w-[160px] flex-1 text-sm"
                        />
                        <span className="w-20 text-right text-xs text-charcoal-500">{p.km !== null ? `${p.km.toFixed(2)} km` : "new"}</span>
                        <Button type="button" size="sm" variant="tertiary" icon={LuTrash2} aria-label={`Delete ${p.name}`} onClick={() => edit((ps) => ps.filter((x) => x.id !== p.id))} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-charcoal-300 p-6 text-center text-sm text-charcoal-600">
              <p className="font-semibold text-charcoal-900">No route uploaded for this race yet.</p>
              <p className="mt-1">
                Upload the course as a GPX file. You can export one from Strava, Garmin Connect, Google My Maps, plotaroute or any route planner.
                Until then the website shows this race&apos;s fallback image.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-charcoal-100 pt-3">
            <Button type="button" variant="secondary" onClick={close} disabled={saving}>
              Close
            </Button>
            <Button type="button" variant="primary" onClick={save} loading={saving} disabled={!path || !dirty}>
              Save route
            </Button>
          </div>
        </div>
      )}
    </Modal>

    <Modal
      open={confirmCloseOpen}
      onClose={() => setConfirmCloseOpen(false)}
      title="Discard unsaved changes?"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setConfirmCloseOpen(false)}>
            Keep editing
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setConfirmCloseOpen(false);
              onClose();
            }}
          >
            Close without saving
          </Button>
        </div>
      }
    >
      <p className="text-sm text-charcoal-700">You have unsaved changes to this route. Are you sure you want to close without saving?</p>
    </Modal>

    <Modal
      open={confirmRemoveOpen}
      onClose={() => setConfirmRemoveOpen(false)}
      title={`Remove route map for ${category.distance}?`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setConfirmRemoveOpen(false)}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={confirmRemove} loading={saving} disabled={saving}>
            Remove route
          </Button>
        </div>
      }
    >
      <p className="text-sm text-charcoal-700">
        The route map for <strong>{category.distance}</strong> will be removed, and the website will show the fallback image instead.
      </p>
    </Modal>
    </>
  );
}
