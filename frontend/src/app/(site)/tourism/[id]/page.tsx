import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { LuArrowRight, LuCheck, LuExternalLink, LuMapPin } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Badge, Breadcrumb, Card, Notice } from "@/components/ui";
import { BookingPanel } from "@/components/tourism/BookingPanel";
import { PackageReviews } from "@/components/tourism/PackageReviews";
import { ReportPackageButton } from "@/components/tourism/ReportPackageButton";
import { TourismMap } from "@/components/tourism/TourismMap";
import { AmenityList, RatingSummary, TrustBadge } from "@/components/tourism/TourismExtras";
import { api } from "@/lib/api";
import { authContext, getCurrentUser } from "@/lib/auth/session";
import { formatDay, googleMapsHref, kindLabel, priceLine } from "@/lib/tourismPackages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const load = cache(async (id: string) => {
  if (!UUID.test(id)) return null;
  return api.tourism.package(id);
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const res = await load((await params).id);
  if (!res?.success || !res.data) return { title: "Tourism | Rajgir Marathon" };
  return { title: `${res.data.title} | Tourism | Rajgir Marathon`, description: res.data.summary };
}

/** One bookable package: details, policy, and the booking request form. */
export default async function TourismPackagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [res, user, ctx] = await Promise.all([load(id), getCurrentUser(), authContext()]);
  if (!res) notFound();
  if (!res.success || !res.data) {
    if (res.statusCode === 404) notFound();
    return (
      <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 py-10">
          <Notice tone="warning" title="This offer could not be loaded">
            {res.error ?? "Please refresh the page in a moment."}
          </Notice>
        </main>
        <SiteFooter />
      </div>
    );
  }
  const pkg = res.data;
  const mapsHref = googleMapsHref(pkg.mapsUrl, pkg.partner);
  const activeStatuses = new Set(["REQUESTED", "AWAITING_PAYMENT", "CONFIRMED", "CHECKED_IN"]);
  const [myBookingsRes, myReportsRes] = user && ctx
    ? await Promise.all([api.tourism.myBookings(ctx), api.tourism.myPackageReports(ctx).catch(() => null)])
    : [null, null];
  const existingBooking =
    myBookingsRes?.success && myBookingsRes.data
      ? (myBookingsRes.data.find((b) => b.packageId === pkg.id && activeStatuses.has(b.status)) ?? null)
      : null;
  const existingReport =
    myReportsRes?.success && myReportsRes.data
      ? (myReportsRes.data.find((r) => r.packageId === pkg.id && r.status === "OPEN") ?? null)
      : null;
  // Only a stay or tour that has happened can be reviewed (the server decides this as canReview).
  const reviewableBooking =
    myBookingsRes?.success && myBookingsRes.data ? (myBookingsRes.data.find((b) => b.packageId === pkg.id && b.canReview) ?? null) : null;

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Tourism", href: "/tourism" }, { label: pkg.title }]} />

          <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_380px]">
            <div className="min-w-0 space-y-5">
              <div className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
                {pkg.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pkg.imageUrl} alt={pkg.title} className="aspect-[16/9] w-full object-cover" />
                ) : null}
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="heritage">{kindLabel(pkg.kind)}</Badge>
                    {pkg.runnerDiscountPct > 0 ? <Badge tone="success">{pkg.runnerDiscountPct}% off for runners</Badge> : null}
                    <TrustBadge verified={pkg.partner.verified} />
                  </div>
                  <h1 className="mt-3 font-barlow text-3xl font-bold uppercase leading-tight text-charcoal-900 sm:text-4xl">{pkg.title}</h1>
                  <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-charcoal-600">
                    <LuMapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden />
                    <span>
                      <Link href={`/tourism/hotel/${pkg.partner.id}`} className="underline-offset-2 hover:text-brand-red hover:underline">
                        {pkg.partner.businessName}
                      </Link>{" "}
                      · {pkg.partner.location}
                      {pkg.partner.distanceKm != null
                        ? ` · about ${pkg.partner.distanceKm} km from the start line (straight line)`
                        : pkg.partner.distanceFromStartLine
                          ? ` · ${pkg.partner.distanceFromStartLine} from the start line`
                          : ""}
                    </span>
                  </p>
                  <div className="mt-2">
                    <RatingSummary rating={pkg.rating} />
                  </div>
                  {mapsHref ? (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:border-brand-red hover:text-brand-red"
                    >
                      <LuMapPin className="h-3.5 w-3.5 text-brand-red" aria-hidden />
                      Open in Google Maps
                      <LuExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  ) : null}
                  <p className="mt-4 text-base font-medium text-charcoal-700">{pkg.summary}</p>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-charcoal-600">{pkg.description}</p>
                </div>
              </div>

              {pkg.includes.length ? (
                <Card>
                  <h2 className="text-base font-bold">What&apos;s included</h2>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {pkg.includes.map((i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-charcoal-700">
                        <LuCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> {i}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}

              <AmenityList amenities={[...new Set([...(pkg.amenities ?? []), ...(pkg.partner.amenities ?? [])])]} />

              <Card>
                <h2 className="text-base font-bold">Good to know</h2>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold uppercase text-charcoal-500">Price</dt>
                    <dd className="font-semibold">{priceLine(pkg)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase text-charcoal-500">Available</dt>
                    <dd className="font-semibold">
                      {formatDay(pkg.availableFrom)} – {formatDay(pkg.availableTo)}
                    </dd>
                  </div>
                  {pkg.kind === "STAY" ? (
                    <>
                      <div>
                        <dt className="text-xs font-semibold uppercase text-charcoal-500">Length of stay</dt>
                        <dd className="font-semibold">
                          {pkg.minNights}–{pkg.maxNights} nights
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase text-charcoal-500">Guests per room</dt>
                        <dd className="font-semibold">Up to {pkg.maxGuestsPerUnit}</dd>
                      </div>
                    </>
                  ) : null}
                  {pkg.kind === "PACKAGE" ? (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-charcoal-500">Duration</dt>
                      <dd className="font-semibold">{pkg.durationNights > 0 ? `${pkg.durationNights} night${pkg.durationNights === 1 ? "" : "s"}` : "Day package"}</dd>
                    </div>
                  ) : null}
                </dl>
                <h3 className="mt-5 text-sm font-bold">Cancellation policy</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-charcoal-600">{pkg.cancellationPolicy}</p>
              </Card>

              {pkg.partner.latitude != null && pkg.partner.longitude != null ? (
                <div>
                  <TourismMap
                    title={`Where ${pkg.partner.businessName} is`}
                    height={300}
                    pins={[
                      { id: "start", latitude: pkg.startLine.latitude, longitude: pkg.startLine.longitude, label: `${pkg.startLine.name} (start / finish, approximate)`, kind: "start" },
                      { id: pkg.partner.id, latitude: pkg.partner.latitude, longitude: pkg.partner.longitude, label: pkg.partner.businessName },
                    ]}
                  />
                </div>
              ) : null}

              <PackageReviews
                packageId={pkg.id}
                partnerName={pkg.partner.businessName}
                reviews={pkg.reviews ?? []}
                rating={pkg.rating}
                currentUserId={user?.id ?? null}
                currentUserRole={user?.role ?? null}
                ownerUserId={pkg.ownerUserId ?? null}
                reviewableBooking={reviewableBooking}
              />

              <Link
                href={`/tourism/hotel/${pkg.partner.id}`}
                className="flex items-center justify-between rounded-card border border-charcoal-200 bg-white p-4 text-sm font-semibold text-charcoal-800 hover:border-brand-red hover:text-brand-red"
              >
                <span>See all rooms and offers from {pkg.partner.businessName}</span>
                <LuArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <BookingPanel
                pkg={pkg}
                signedIn={Boolean(user)}
                defaultName={user?.name ?? ""}
                defaultPhone={user?.phone ?? ""}
                loginHref={`/login?redirect=${encodeURIComponent(`/tourism/${pkg.id}`)}`}
                existingBooking={existingBooking}
                isOwner={Boolean(user?.id && pkg.ownerUserId && user.id === pkg.ownerUserId)}
              />
              <ReportPackageButton
                packageId={pkg.id}
                packageTitle={pkg.title}
                signedIn={Boolean(user)}
                isOwner={Boolean(user?.id && pkg.ownerUserId && user.id === pkg.ownerUserId)}
                existingReport={existingReport}
              />
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
