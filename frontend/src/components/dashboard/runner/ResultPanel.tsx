import { formatDuration, formatPace } from "@/lib/event";
import type { ApiRaceResult } from "@/lib/api";
import { Panel } from "@/components/portal/primitives";

const NOT_FINISHED: Record<Exclude<ApiRaceResult["status"], "FINISHED">, string> = {
  DNF: "You did not finish this race.",
  DNS: "You did not start this race.",
  DSQ: "This entry was disqualified. Contact the help desk if you think this is wrong.",
};

/** Shown instead of the race-day facts once the official result is published. */
export function ResultPanel({ result, ageGroup, distanceKm }: { result: ApiRaceResult; ageGroup: string; distanceKm: number }) {
  if (result.status !== "FINISHED") {
    return (
      <Panel title="Result">
        <p style={{ margin: 0 }}>{NOT_FINISHED[result.status]}</p>
      </Panel>
    );
  }
  return (
    <Panel title="Result">
      <dl className="pt-facts pt-facts--big">
        <div>
          <dt>Net time</dt>
          <dd>{formatDuration(result.netTimeSeconds)}</dd>
        </div>
        {result.netTimeSeconds ? (
          <div>
            <dt>Pace</dt>
            <dd>{formatPace(result.netTimeSeconds, distanceKm)}</dd>
          </div>
        ) : null}
      </dl>
      <dl className="pt-facts" style={{ marginTop: 20 }}>
        {result.overallRank ? (
          <div>
            <dt>Overall</dt>
            <dd>#{result.overallRank}</dd>
          </div>
        ) : null}
        {result.categoryRank ? (
          <div>
            <dt>{ageGroup}</dt>
            <dd>#{result.categoryRank}</dd>
          </div>
        ) : null}
      </dl>
    </Panel>
  );
}
