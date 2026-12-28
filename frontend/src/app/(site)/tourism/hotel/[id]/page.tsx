import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LuBed, LuMapPin } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Badge, Breadcrumb, Card, EmptyState, Notice } from "@/components/ui";
import { PackageCard } from "@/components/tourism/PackageCard";
import { TourismMap } from "@/components/tourism/TourismMap";
import { AmenityList, RatingSummary, ReviewList, TrustBadge } from "@/components/tourism/TourismExtras";
import { api, type ApiTourismPackage } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { formatInr } from "@/lib/tourismPackages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(id: string) {
  if (!UUID.test(id)) return null;
  return api.tourism.partner(id);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const res = await load((await params).id);
  if (!res?.success || !res.data) return { title: "Tourism | Rajgir Marathon" };
  const p = res.data.partner;
  return { title: `${p.businessName} | Tourism | Rajgir Marathon`, description: `${p.serviceType} in ${p.location}: rooms, packages and guest reviews.` };
}

const GROUPS: { kinds: string[]; title: string }[] = [
  { kinds: ["STAY"], title: "Room types" },
  { kinds: ["PACKAGE"], title: "Stay packages" },
  { kinds: ["TOUR", "TRANSPORT", "OTHER"], title: "Tours, transfers and more" },
];

/** A hotel or operator page: every live room type and offer of one partner, its amenities, map and reviews. */
export default async function TourismPartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [res, user] = await Promise.all([load(id), getCurrentUser()]);
  if (!res) notFound();
  if (!res.success || !res.data) {
    if (res.statusCode === 404) notFound();
    return (
      <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-10">
          <Notice tone="warning" title="This page could not be loaded">
            {res.error ?? "Please refresh the page in a moment."}
          </Notice>
        </main>
        <SiteFooter />
      </div>
    );
  }
  const { partner, packages, reviews, startLine, ownerUserId } = res.data;
  const from = packages.length ? Math.min(...packages.map((p) => p.priceInr)) : null;
  const groups = GROUPS.map((g) => ({ ...g, items: packages.filter((p) => g.kinds.includes(p.kind)) })).filter((g) => g.items.length);

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Tourism", href: "/tourism" }, { label: partner.businessName }]} />

          <Card className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="heritage">{partner.serviceType}</Badge>
              <TrustBadge verified={partner.verified} />
            </div>
            <h1 className="mt-3 font-barlow text-3xl font-bold uppercase leading-tight sm:text-4xl">{partner.businessName}</h1>
            <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-charcoal-600">
              <LuMapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden />
              <span>
                {partner.location}
                {partner.distanceKm != null
                  ? ` · about ${partner.distanceKm} km from the start line (straight line)`
                  : partner.distanceFromStartLine
                    ? ` · ${partner.distanceFromStartLine} from the start line`
                    : ""}
              </span>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <RatingSummary rating={partner.rating} />
              {from != null ? <span className="text-sm text-charcoal-600">From {formatInr(from)}</span> : null}
            </div>
          </Card>

          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_360px]">
            <div className="min-w-0 space-y-6">
              {groups.length ? (
                groups.map((g) => (
                  <section key={g.title} aria-labelledby={`grp-${g.kinds[0]}`}>
                    <h2 id={`grp-${g.kinds[0]}`} className="mb-3 font-barlow text-xl font-bold uppercase">
                      {g.title}
                    </h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {g.items.map((p: ApiTourismPackage) => (
                        <PackageCard key={p.id} pkg={p} hidePartner />
                      ))}
                    </div>
                  </section>
                ))
              ) : (
                <EmptyState icon={LuBed} title="Nothing bookable right now" description="This partner has no live offers at the moment. Check back closer to race weekend." />
              )}
              <ReviewList
                reviews={reviews}
                rating={partner.rating}
                viewer={user ? { id: user.id, role: user.role ?? null } : null}
                ownerUserId={ownerUserId ?? null}
                pagePath={`/tourism/hotel/${partner.id}`}
              />
            </div>
            <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
              <AmenityList amenities={partner.amenities} title="Property amenities" />
              {partner.latitude != null && partner.longitude != null ? (
                <TourismMap
                  title={`Where ${partner.businessName} is`}
                  width={360}
                  height={280}
                  pins={[
                    { id: "start", latitude: startLine.latitude, longitude: startLine.longitude, label: `${startLine.name} (start / finish, approximate)`, kind: "start" },
                    { id: partner.id, latitude: partner.latitude, longitude: partner.longitude, label: partner.businessName },
                  ]}
                />
              ) : null}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
