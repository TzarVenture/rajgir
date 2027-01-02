import Link from "next/link";
import { LuBadgeCheck, LuBed, LuBus, LuCompass, LuMapPin, LuPackage, LuStar } from "react-icons/lu";
import type { IconType } from "react-icons";
import { Badge } from "@/components/ui";
import type { ApiTourismPackage } from "@/lib/api";
import { amenityLabel, formatDay, kindLabel, priceLine } from "@/lib/tourismPackages";

const KIND_ICON: Record<string, IconType> = { STAY: LuBed, PACKAGE: LuPackage, TRANSPORT: LuBus, TOUR: LuCompass };

/** One bookable offer on the public Tourism page. The whole card links to the package page. */
export function PackageCard({ pkg, hidePartner = false }: { pkg: ApiTourismPackage; hidePartner?: boolean }) {
  const Icon = KIND_ICON[pkg.kind] ?? LuCompass;
  const partner = pkg.partner;
  const distance =
    partner.distanceKm != null ? `about ${partner.distanceKm} km from start` : partner.distanceFromStartLine ? `${partner.distanceFromStartLine} from start` : partner.location;
  const amenities = [...new Set([...(pkg.amenities ?? []), ...(partner.amenities ?? [])])];
  const rating = pkg.rating?.count ? pkg.rating : null;
  return (
    <Link
      href={`/tourism/${pkg.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-card border border-charcoal-200 bg-white transition-shadow hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-[#FBEFD3] to-[#F3E3BC]">
        {pkg.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pkg.imageUrl} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Icon className="h-12 w-12 text-[#C78A12]/60" aria-hidden />
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <Badge tone="heritage" className="bg-white/95">
            {kindLabel(pkg.kind)}
          </Badge>
          {pkg.featured ? <Badge tone="brand">Featured</Badge> : null}
          {pkg.totalCapacity != null && pkg.totalRemaining != null ? (
            pkg.totalRemaining === 0 ? (
              <Badge tone="error">Sold out</Badge>
            ) : pkg.totalRemaining <= 10 ? (
              <Badge tone="warning">{pkg.totalRemaining} slots left</Badge>
            ) : null
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-bold leading-snug text-charcoal-900 group-hover:text-brand-red">{pkg.title}</h3>
          {rating ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-charcoal-900 px-1.5 py-0.5 text-xs font-bold text-white" title={`${rating.count} review${rating.count === 1 ? "" : "s"}`}>
              <LuStar className="h-3 w-3" aria-hidden /> {rating.average?.toFixed(1)}
              <span className="sr-only"> out of 5 from {rating.count} reviews</span>
            </span>
          ) : null}
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-charcoal-500">
          <LuMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{hidePartner ? distance : `${partner.businessName} · ${distance}`}</span>
          {partner.verified && !hidePartner ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[#1D7A3E]" title="Documents checked by the organisers">
              <LuBadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified
            </span>
          ) : null}
        </p>
        <p className="mt-2 line-clamp-2 text-sm text-charcoal-600">{pkg.summary}</p>
        {pkg.includes.length ? (
          <p className="mt-2 line-clamp-1 text-xs text-charcoal-500">Includes: {pkg.includes.slice(0, 3).join(" · ")}</p>
        ) : null}
        {amenities.length ? (
          <ul className="mt-2 flex flex-wrap gap-1" aria-label="Amenities">
            {amenities.slice(0, 4).map((a) => (
              <li key={a} className="rounded-full bg-surface-soft px-2 py-0.5 text-[11px] font-semibold text-charcoal-600">
                {amenityLabel(a)}
              </li>
            ))}
            {amenities.length > 4 ? <li className="px-1 text-[11px] text-charcoal-500">+{amenities.length - 4} more</li> : null}
          </ul>
        ) : null}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-4">
          <div>
            <p className="text-lg font-bold text-charcoal-900">{priceLine(pkg)}</p>
            <p className="text-[11px] text-charcoal-500">
              {formatDay(pkg.availableFrom)} – {formatDay(pkg.availableTo)}
            </p>
          </div>
          {pkg.runnerDiscountPct > 0 ? <Badge tone="success">{pkg.runnerDiscountPct}% off for runners</Badge> : null}
        </div>
      </div>
    </Link>
  );
}
