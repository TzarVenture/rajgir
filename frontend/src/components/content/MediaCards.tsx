import Link from "next/link";
import { LuDownload, LuFileText, LuImage, LuNewspaper } from "react-icons/lu";
import type { ApiPublicAlbum, ApiPublicMediaItem, ApiPublicPressSummary } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/content/format";

/** Album covers linking to `${basePath}/${slug}`. */
export function AlbumGrid({ albums, basePath }: { albums: ApiPublicAlbum[]; basePath: string }) {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {albums.map((a) => (
        <li key={a.slug}>
          <Link href={`${basePath}/${a.slug}`} className="group block overflow-hidden rounded-card border border-charcoal-200 bg-white shadow-2xs transition hover:border-brand-red/40 hover:shadow-sm">
            <div className="aspect-[4/3] overflow-hidden bg-charcoal-100">
              {a.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.coverUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              ) : (
                <span className="flex h-full items-center justify-center text-charcoal-400">
                  <LuImage className="h-10 w-10" aria-hidden />
                </span>
              )}
            </div>
            <div className="p-4">
              <h3 className="font-bold text-charcoal-900 group-hover:text-brand-red">{a.title}</h3>
              <p className="mt-1 text-xs text-charcoal-500">
                {a.photoCount} photos
                {a.eventDate ? ` · ${formatDate(a.eventDate)}` : ""}
                {a.raceCategory ? ` · ${a.raceCategory.distance}` : ""}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PressList({ items }: { items: ApiPublicPressSummary[] }) {
  return (
    <ul className="space-y-4">
      {items.map((p) => (
        <li key={p.slug}>
          <Link href={`/media/press-releases/${p.slug}`} className="group flex flex-col gap-4 overflow-hidden rounded-card border border-charcoal-200 bg-white p-4 shadow-2xs transition hover:border-brand-red/40 sm:flex-row">
            <div className="aspect-[16/9] w-full shrink-0 overflow-hidden rounded-lg bg-charcoal-100 sm:w-56">
              {p.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.coverUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-charcoal-400">
                  <LuNewspaper className="h-8 w-8" aria-hidden />
                </span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-500">{formatDate(p.publishedAt)}</p>
              <h3 className="mt-1 text-lg font-bold text-charcoal-900 group-hover:text-brand-red">{p.title}</h3>
              <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-charcoal-600">{p.summary}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Press-kit downloads. */
export function DownloadList({ items }: { items: ApiPublicMediaItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {items.map((f) => (
        <li key={f.id} className="flex gap-4 rounded-card border border-charcoal-200 bg-white p-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-charcoal-100 text-charcoal-500">
            {f.kind === "IMAGE" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.url} alt="" loading="lazy" className="h-full w-full object-contain" />
            ) : (
              <LuFileText className="h-7 w-7" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-charcoal-900">{f.title ?? f.fileName ?? "File"}</p>
            {f.caption ? <p className="mt-0.5 text-sm text-charcoal-600">{f.caption}</p> : null}
            <a
              href={f.url}
              download={f.source === "UPLOAD" ? (f.fileName ?? true) : undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-red hover:underline"
            >
              <LuDownload className="h-4 w-4" aria-hidden />
              Download{f.bytes ? ` (${formatBytes(f.bytes)})` : ""}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}
