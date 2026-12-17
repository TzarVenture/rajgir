import Link from "next/link";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";

/** The bib as the runner will see it on the course. Colours come from the race category, as printed. */
export function BibStub({
  bibNumber,
  bibName,
  distance,
  color,
  ink,
}: {
  bibNumber: string | null;
  bibName: string;
  distance: string;
  color: string;
  ink: string;
}) {
  return (
    <Link href="/dashboard/runner/bib" className="pt-bibstub" aria-label={bibNumber ? `Open bib pass, bib ${bibNumber}` : "Open bib pass"}>
      <div className="pt-bibstub__band" style={{ backgroundColor: color, color: ink }}>
        <span>{distance}</span>
        <span>Bib</span>
      </div>
      <div className="pt-bibstub__body">
        {bibNumber ? (
          <span className="pt-bibstub__number">{bibNumber}</span>
        ) : (
          <span className="pt-bibstub__number pt-bibstub__number--empty">Number not allotted yet</span>
        )}
        <span className="pt-bibstub__name">{bibName}</span>
      </div>
      <div className="pt-bibstub__foot">
        <span>Open bib pass</span>
        <PortalIcon name="chevron" size={16} />
      </div>
    </Link>
  );
}
