import Link from "next/link";
import { formatClock, formatCutoff, formatINR } from "@/lib/event";
import { registerHref, type RaceCategoryView } from "@/lib/raceCategory";

/** "21.1 KM" -> { num: "21.1", unit: "KM" } for the bib stub. Anything unusual is shown whole. */
function splitDistance(distance: string): { num: string; unit: string } {
  const m = distance.trim().match(/^([\d.,]+)\s*(.*)$/);
  return m ? { num: m[1], unit: m[2] || "KM" } : { num: distance, unit: "" };
}

/**
 * One race in the comparison list. The stub is coloured like the printed bib for that race (from the race data).
 * Bookable: one Register button. Not bookable: the reason, and no button.
 */
export function RaceRow({ race: c }: { race: RaceCategoryView }) {
  const { num, unit } = splitDistance(c.distance);
  // Only what staff entered in the admin console (Events); the view's built-in fallback copy is not shown here.
  const description = c.description?.trim() ?? "";
  const perks = (Array.isArray(c.perks) ? c.perks : []).map((p) => p.trim()).filter(Boolean);
  const loc = c.location ?? null;
  const placeName = loc?.name?.trim() || "the race start";
  const venueNote = loc?.directions?.trim() ?? "";
  const lowStock = c.bookable && c.spotsLeft <= Math.max(25, Math.round(c.capacity * 0.05));

  return (
    <li className="rr-row">
      <div className="rr-stub" style={{ backgroundColor: c.ops.bibColor, color: c.ops.bibInk }} aria-hidden>
        <span className="rr-stub__num">{num}</span>
        <span className="rr-stub__unit">{unit}</span>
      </div>

      <div className="rr-main">
        <h3 className="rr-title">
          <span className="sr-only">{c.distance}, </span>
          {c.title}
        </h3>
        <p className="rr-sub">
          {c.terrain?.trim() ? `${c.terrain.trim()}. ` : ""}
          {c.isTimed ? "Chip timed." : "Not timed."}
        </p>
        {loc ? (
          <p className="rr-venue">
            <span className="rr-venue__name">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
                <circle cx="12" cy="9.5" r="2.5" />
              </svg>
              Starts at {placeName}
            </span>
            <a className="rr-venue__go" href={loc.mapsUrl} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${placeName} in Google Maps (opens in a new tab)`}>
              Get directions
            </a>
          </p>
        ) : null}
      </div>

      <dl className="rr-facts">
        <div className="rr-f rr-f--start">
          <dt>Start</dt>
          <dd>{formatClock(c.startTime)}</dd>
        </div>
        <div className="rr-f rr-f--cutoff">
          <dt>Cut-off</dt>
          <dd>{c.cutoffMinutes > 0 ? formatCutoff(c.cutoffMinutes) : "-"}</dd>
        </div>
        <div className="rr-f rr-f--age">
          <dt>Min. age</dt>
          <dd>{c.minAge}+</dd>
        </div>
      </dl>

      <p className="rr-fee">{formatINR(c.fee)}</p>

      <div className="rr-action">
        {c.bookable ? (
          <>
            <Link href={registerHref(c)} className="rd-btn rd-btn-primary" aria-label={`Register for ${c.distance}`}>
              Register
            </Link>
            {lowStock ? <p className="rr-left">Only {c.spotsLeft} places left</p> : null}
          </>
        ) : (
          <p className="rr-status">{c.unavailableLabel}</p>
        )}
      </div>

      {description || perks.length > 0 || venueNote ? (
        <details className="rr-more">
          <summary>Details</summary>
          {description ? <p className="rr-desc">{description}</p> : null}
          {venueNote ? <p className="rr-desc">Getting there: {venueNote}</p> : null}
          {perks.length > 0 ? (
            <ul>
              {perks.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </details>
      ) : null}
    </li>
  );
}
