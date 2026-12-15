"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuArrowDown, LuArrowLeft, LuArrowUp, LuExternalLink, LuImage, LuStar, LuTags, LuUpload } from "react-icons/lu";
import {
  albumStatusAction,
  contentChangedAction,
  deleteAlbumAction,
  deleteItemAction,
  reorderAlbumAction,
  tagBibsAction,
  updateAlbumAction,
  updateItemAction,
} from "@/app/actions/adminContent";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminAlbumDetail, ApiAdminMediaItem, ApiGallerySection } from "@/lib/api";
import { bibRowsFromCsv } from "@/lib/content/csv";
import { formatBytes } from "@/lib/content/format";
import { tooLarge, uploadContentFile } from "@/lib/content/upload";
import { AdminActionProvider, FormActions, useAdminAction } from "@/components/admin/shared";
import { ContentStatusBadge, SECTION_LABEL, UploadProgress, fileInputClass } from "./common";

type Race = { id: string; label: string };
/** Photos upload three at a time: quick, without flooding the connection. */
const PARALLEL = 3;

export function AlbumAdminView({ album, error, races }: { album: ApiAdminAlbumDetail | null; error: string | null; races: Race[] }) {
  return (
    <div className="space-y-6">
      <Link href="/admin/media" className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal-600 hover:text-brand-red">
        <LuArrowLeft className="h-4 w-4" aria-hidden /> All albums
      </Link>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {album ? (
        <AdminActionProvider>
          <Album album={album} races={races} />
        </AdminActionProvider>
      ) : null}
    </div>
  );
}

function publicHref(album: ApiAdminAlbumDetail) {
  return album.section === "RACE_DAY" ? `/results/photos/${album.slug}` : `/media/photos/${album.slug}`;
}

function Album({ album, races }: { album: ApiAdminAlbumDetail; races: Race[] }) {
  const router = useRouter();
  const { run, confirmRun, pending } = useAdminAction();
  const [dialog, setDialog] = useState<"details" | "bibs" | null>(null);
  const [editing, setEditing] = useState<ApiAdminMediaItem | null>(null);
  const photos = album.items;
  const visible = photos.filter((p) => p.status === "PUBLISHED").length;
  const coverId = album.coverItemId ?? photos[0]?.id ?? null;

  function move(index: number, by: -1 | 1) {
    const ids = photos.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + by, 0, moved);
    run(() => reorderAlbumAction(album.id, ids), "Order saved.");
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-charcoal-200 pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{album.title}</h1>
            <ContentStatusBadge status={album.status} />
          </div>
          <p className="text-sm text-charcoal-600">
            {SECTION_LABEL[album.section]} · {photos.length} photos ({visible} visible){album.raceCategory ? ` · ${album.raceCategory.distance}` : ""}
          </p>
          {album.status === "PUBLISHED" ? (
            <Link href={publicHref(album)} target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
              View on the website <LuExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => setDialog("details")}>
            Edit details
          </Button>
          {album.section === "RACE_DAY" ? (
            <Button type="button" size="sm" variant="secondary" icon={LuTags} onClick={() => setDialog("bibs")} disabled={photos.length === 0}>
              Tag bibs from sheet
            </Button>
          ) : null}
          {album.status === "PUBLISHED" ? (
            <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => albumStatusAction(album.id, "HIDDEN"), "Album hidden from the website.")}>
              Hide album
            </Button>
          ) : (
            <Button type="button" size="sm" variant="primary" disabled={pending || visible === 0} onClick={() => run(() => albumStatusAction(album.id, "PUBLISHED"), "Album is live.")}>
              Publish album
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() =>
              confirmRun(
                `Delete "${album.title}" and all ${photos.length} photos? The files are removed from storage and cannot be recovered.`,
                async () => {
                  const res = await deleteAlbumAction(album.id);
                  if (res.success) router.push("/admin/media");
                  return res;
                },
                "Album deleted.",
              )
            }
          >
            Delete
          </Button>
        </div>
      </header>

      {album.description ? <p className="max-w-3xl text-sm text-charcoal-700">{album.description}</p> : null}

      <Uploader albumId={album.id} />

      {photos.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">No photos yet. Upload some above.</div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {photos.map((p, i) => (
            <li key={p.id} className={`overflow-hidden rounded-card border bg-white ${p.status === "PUBLISHED" ? "border-charcoal-200" : "border-dashed border-charcoal-300 opacity-70"}`}>
              <div className="relative aspect-square bg-charcoal-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={p.caption ?? p.title ?? ""} loading="lazy" className="h-full w-full object-cover" />
                <div className="absolute left-1.5 top-1.5 flex gap-1">
                  {p.id === coverId ? <Badge tone="brand">Cover</Badge> : null}
                  {p.status !== "PUBLISHED" ? <Badge tone="neutral">Hidden</Badge> : null}
                </div>
              </div>
              <div className="space-y-1.5 p-2">
                <p className="truncate text-xs text-charcoal-600" title={p.originalName ?? undefined}>
                  {p.caption || p.originalName || "Photo"} · {formatBytes(p.bytes)}
                </p>
                {p.bibNumbers.length ? <p className="truncate text-xs font-semibold text-charcoal-800">Bibs {p.bibNumbers.join(", ")}</p> : null}
                <div className="flex flex-wrap gap-1">
                  <IconBtn label="Move earlier" disabled={pending || i === 0} onClick={() => move(i, -1)}>
                    <LuArrowUp className="h-3.5 w-3.5" />
                  </IconBtn>
                  <IconBtn label="Move later" disabled={pending || i === photos.length - 1} onClick={() => move(i, 1)}>
                    <LuArrowDown className="h-3.5 w-3.5" />
                  </IconBtn>
                  <IconBtn label="Use as cover" disabled={pending || p.id === coverId} onClick={() => run(() => updateAlbumAction(album.id, { coverItemId: p.id }), "Cover photo set.")}>
                    <LuStar className="h-3.5 w-3.5" />
                  </IconBtn>
                  <button type="button" className="rounded-md border border-charcoal-200 px-2 py-1 text-xs font-semibold text-charcoal-700 hover:bg-charcoal-50" onClick={() => setEditing(p)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="rounded-md border border-charcoal-200 px-2 py-1 text-xs font-semibold text-charcoal-700 hover:bg-charcoal-50 disabled:opacity-50"
                    onClick={() => run(() => updateItemAction(p.id, { status: p.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED" }), p.status === "PUBLISHED" ? "Photo hidden." : "Photo shown.")}
                  >
                    {p.status === "PUBLISHED" ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog === "details" ? <DetailsDialog album={album} races={races} onClose={() => setDialog(null)} /> : null}
      {dialog === "bibs" ? <BibSheetDialog albumId={album.id} onClose={() => setDialog(null)} /> : null}
      {editing ? (
        <PhotoDialog
          photo={editing}
          raceDay={album.section === "RACE_DAY"}
          onClose={() => setEditing(null)}
          onDelete={() => {
            const photo = editing;
            setEditing(null);
            confirmRun("Delete this photo? The file is removed from storage.", () => deleteItemAction(photo.id), "Photo deleted.");
          }}
        />
      ) : null}
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded-md border border-charcoal-200 p-1.5 text-charcoal-700 hover:bg-charcoal-50 disabled:opacity-40">
      {children}
    </button>
  );
}

/** Pick or drop many photos; they upload a few at a time with progress, and failures are listed. */
function Uploader({ albumId }: { albumId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  async function upload(list: FileList | File[]) {
    const files = Array.from(list).filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (files.length === 0) return;
    const errors: string[] = [];
    const queue = files.filter((f) => {
      const big = tooLarge(f);
      if (big) errors.push(big);
      return !big;
    });
    let done = 0;
    setFailures([]);
    setBusy({ done, total: queue.length });
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const res = await uploadContentFile("album-photo", file, { id: albumId });
        if (!res.ok) errors.push(res.error ?? `${file.name}: upload failed.`);
        done += 1;
        setBusy((b) => (b ? { ...b, done } : b));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    setBusy(null);
    setFailures(errors);
    await contentChangedAction("/admin/media");
    router.refresh();
  }

  return (
    <section
      aria-label="Upload photos"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!busy) void upload(e.dataTransfer.files);
      }}
      className={`space-y-3 rounded-card border-2 border-dashed p-5 ${dragging ? "border-brand-red bg-brand-red/5" : "border-charcoal-300 bg-white"}`}
    >
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-charcoal-100 text-charcoal-600">
          <LuImage className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-sm text-charcoal-600">
          <p className="font-semibold text-charcoal-900">Drop photos here or choose files</p>
          <p>JPEG, PNG or WebP up to 15 MB each. GPS location is removed from photos before they are stored.</p>
        </div>
        <label className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-btn bg-brand-red px-4 text-xs font-semibold text-white hover:bg-brand-red-dark ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <LuUpload className="h-4 w-4" aria-hidden />
          Choose photos
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            disabled={Boolean(busy)}
            onChange={(e) => {
              if (e.target.files) void upload(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {busy ? <UploadProgress label={`Uploading ${busy.done} of ${busy.total}`} fraction={busy.total ? busy.done / busy.total : 1} /> : null}
      {failures.length ? (
        <Notice tone="error" title={`${failures.length} files were not uploaded`}>
          <ul className="list-disc space-y-0.5 pl-5">
            {failures.slice(0, 20).map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </section>
  );
}

function DetailsDialog({ album, races, onClose }: { album: ApiAdminAlbumDetail; races: Race[]; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({
    title: album.title,
    slug: album.slug,
    description: album.description ?? "",
    section: album.section,
    raceCategoryId: album.raceCategoryId ?? "",
    eventDate: album.eventDate ? album.eventDate.slice(0, 10) : "",
  });
  return (
    <Modal open onClose={onClose} title="Album details">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              updateAlbumAction(album.id, {
                title: form.title.trim(),
                slug: form.slug.trim(),
                description: form.description.trim() || null,
                section: form.section,
                raceCategoryId: form.raceCategoryId || null,
                eventDate: form.eventDate || null,
              }),
            "Album saved.",
            onClose,
          );
        }}
      >
        <Field htmlFor="ad-title" label="Title" required>
          <TextInput id="ad-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={3} maxLength={160} />
        </Field>
        <Field htmlFor="ad-slug" label="Web address" hint="Lowercase letters, numbers and hyphens. Changing it breaks links already shared.">
          <TextInput id="ad-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required minLength={3} maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <Field htmlFor="ad-section" label="Shown on">
          <Select id="ad-section" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value as ApiGallerySection })}>
            <option value="EVENT">Media page</option>
            <option value="RACE_DAY">Results page</option>
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="ad-race" label="Race">
            <Select id="ad-race" value={form.raceCategoryId} onChange={(e) => setForm({ ...form, raceCategoryId: e.target.value })}>
              <option value="">Not tied to one race</option>
              {races.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="ad-date" label="Date">
            <TextInput id="ad-date" type="date" value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} />
          </Field>
        </div>
        <Field htmlFor="ad-desc" label="Description">
          <Textarea id="ad-desc" rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} />
      </form>
    </Modal>
  );
}

function PhotoDialog({ photo, raceDay, onClose, onDelete }: { photo: ApiAdminMediaItem; raceDay: boolean; onClose: () => void; onDelete: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ caption: photo.caption ?? "", bibs: photo.bibNumbers.join(", ") });
  return (
    <Modal open onClose={onClose} title="Photo">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateItemAction(photo.id, { caption: form.caption.trim() || null, ...(raceDay ? { bibNumbers: form.bibs } : {}) }), "Photo saved.", onClose);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.url} alt="" className="max-h-72 w-full rounded-lg bg-charcoal-100 object-contain" />
        <p className="text-xs text-charcoal-500">{photo.originalName}</p>
        <Field htmlFor="ph-caption" label="Caption" hint="Shown under the photo and read out by screen readers.">
          <TextInput id="ph-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        {raceDay ? (
          <Field htmlFor="ph-bibs" label="Bib numbers in this photo" hint="Separate with commas. Runners find the photo by searching their bib.">
            <TextInput id="ph-bibs" value={form.bibs} onChange={(e) => setForm({ ...form, bibs: e.target.value })} maxLength={600} placeholder="1001, 2045" />
          </Field>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button type="button" variant="tertiary" size="md" onClick={onDelete} disabled={pending}>
            Delete photo
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={pending}>
              Save
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function BibSheetDialog({ albumId, onClose }: { albumId: string; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [rows, setRows] = useState<Array<{ file: string; bibs: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title="Tag bib numbers from a sheet">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!rows) return;
          run(
            async () => {
              const res = await tagBibsAction(albumId, rows);
              if (!res.success || !res.data) return res;
              const missing = res.data.notFoundCount ? ` ${res.data.notFoundCount} file names did not match a photo in this album (${res.data.notFound.slice(0, 5).join(", ")}).` : "";
              return { success: true, message: `Tagged ${res.data.tagged} photos.${missing}` };
            },
            "Photos tagged.",
            onClose,
          );
        }}
      >
        <p className="text-sm text-charcoal-700">
          A CSV from the photographer: the photo&apos;s file name in the first column and its bib numbers in the second (for example <code>IMG_0412.jpg, 1001 2045</code>). Tags on the
          listed photos are replaced.
        </p>
        <Field htmlFor="bib-file" label="Sheet (.csv)">
          <input
            id="bib-file"
            type="file"
            accept=".csv,text/csv"
            className={fileInputClass}
            onChange={async (e) => {
              setError(null);
              const file = e.target.files?.[0];
              if (!file) return setRows(null);
              const parsed = bibRowsFromCsv(await file.text());
              if (parsed.error) {
                setRows(null);
                return setError(parsed.error);
              }
              setRows(parsed.rows);
            }}
          />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {rows ? <p className="text-sm text-charcoal-600">{rows.length} rows ready.</p> : null}
        <FormActions onCancel={onClose} pending={pending} submitLabel="Tag photos" disabled={!rows || rows.length > 5000} />
      </form>
    </Modal>
  );
}
