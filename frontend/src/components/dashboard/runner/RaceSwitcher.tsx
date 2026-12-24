import Link from "next/link";

/** Switch between the races a runner has entered. Links, so the choice is in the URL (`?reg=`). */
export function RaceSwitcher({
  races,
  active,
  basePath = "/dashboard/runner",
}: {
  races: { registrationNumber: string; label: string }[];
  active: string;
  /** The page to stay on when switching races. */
  basePath?: string;
}) {
  return (
    <nav className="pt-seg" aria-label="Your races">
      {races.map((race) => (
        <Link
          key={race.registrationNumber}
          href={`${basePath}?reg=${encodeURIComponent(race.registrationNumber)}`}
          aria-current={race.registrationNumber === active ? "page" : undefined}
        >
          {race.label}
        </Link>
      ))}
    </nav>
  );
}
