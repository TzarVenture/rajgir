import Link from "next/link";
import { LuBed, LuBus, LuCompass, LuMapPin, LuPackage } from "react-icons/lu";
import type { IconType } from "react-icons";
import { Badge } from "@/components/ui";
import type { ApiTourismPackage } from "@/lib/api";
import { formatDay, kindLabel, priceLine } from "@/lib/tourismPackages";

const KIND_ICON: Record<string, IconType> = { STAY: LuBed, PACKAGE: LuPackage, TRANSPORT: LuBus, TOUR: LuCompass };

/** One bookable offer on the public Tourism page. The whole card links to the package page. */
export function PackageCard({ pkg }: { pkg: ApiTourismPackage }) {
  const Icon = KIND_ICON[pkg.kind] ?? LuCompass;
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
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 className="text-base font-bold leading-snug text-charcoal-900 group-hover:text-brand-red">{pkg.title}</h3>
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-charcoal-500">
          <LuMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {pkg.partner.businessName} · {pkg.partner.distanceFromStartLine ? `${pkg.partner.distanceFromStartLine} from start` : pkg.partner.location}
          </span>
        </p>
        <p className="mt-2 line-clamp-2 text-sm text-charcoal-600">{pkg.summary}</p>
        {pkg.includes.length ? (
          <p className="mt-2 line-clamp-1 text-xs text-charcoal-500">Includes: {pkg.includes.slice(0, 3).join(" · ")}</p>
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
