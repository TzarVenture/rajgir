import { LuBadgeCheck, LuCheck, LuMessageSquareReply, LuShieldCheck, LuStar } from "react-icons/lu";
import { Card } from "@/components/ui";
import type { ApiTourismRating, ApiTourismReview } from "@/lib/api";
import { amenityLabel, stars } from "@/lib/tourismPackages";

/** Shared pieces of the public tourism pages: amenities, trust badge and guest reviews. Server-safe (no hooks). */

export function AmenityList({ amenities, title = "Amenities" }: { amenities: string[]; title?: string }) {
  if (!amenities.length) return null;
  return (
    <Card>
      <h2 className="text-base font-bold">{title}</h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {amenities.map((a) => (
          <li key={a} className="flex items-center gap-2 text-sm text-charcoal-700">
            <LuCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> {amenityLabel(a)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** "Verified" (documents checked) or "Approved partner" (application approved). */
export function TrustBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800" title="Business documents checked by the organisers">
      <LuBadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified business
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800" title="Partner application approved by the organisers">
      <LuShieldCheck className="h-3.5 w-3.5" aria-hidden /> Approved partner
    </span>
  );
}

export function RatingSummary({ rating }: { rating: ApiTourismRating }) {
  if (!rating.count || rating.average == null) return <span className="text-sm text-charcoal-500">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal-800">
      <span className="inline-flex items-center gap-0.5 rounded bg-charcoal-900 px-1.5 py-0.5 text-xs font-bold text-white">
        <LuStar className="h-3 w-3" aria-hidden /> {rating.average.toFixed(1)}
      </span>
      {rating.count} review{rating.count === 1 ? "" : "s"}
    </span>
  );
}

export function ReviewList({ reviews, rating }: { reviews: ApiTourismReview[]; rating: ApiTourismRating }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Guest reviews</h2>
        <RatingSummary rating={rating} />
      </div>
      {reviews.length ? (
        <ul className="mt-4 space-y-4">
          {reviews.map((r) => (
            <li key={r.id} className="border-t border-charcoal-100 pt-4 first:border-0 first:pt-0">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                  {stars(r.rating)}
                </span>
                <span className="font-semibold text-charcoal-800">{r.authorName}</span>
                <span className="text-xs text-charcoal-500">
                  {new Date(r.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                </span>
              </p>
              {r.comment ? <p className="mt-1 whitespace-pre-line text-sm text-charcoal-700">{r.comment}</p> : null}
              {r.partnerReply ? (
                <p className="mt-2 flex gap-2 rounded-lg bg-surface-soft p-3 text-sm text-charcoal-700">
                  <LuMessageSquareReply className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-500" aria-hidden />
                  <span>
                    <span className="font-semibold">Reply from the partner: </span>
                    {r.partnerReply}
                  </span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-charcoal-500">Guests can rate their stay or tour after it has taken place.</p>
      )}
    </Card>
  );
}
