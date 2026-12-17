import { EVENT, formatCutoff, formatDuration } from "@/lib/event";
import { Panel } from "@/components/portal/primitives";

/** When and where the runner starts. Plain facts, no tiles. */
export function RaceDayPanel({
  dateLabel,
  gunLabel,
  cutoffMinutes,
  daysLeft,
  targetFinish,
}: {
  dateLabel: string;
  gunLabel: string;
  cutoffMinutes: number;
  /** Whole days until race day; 0 on the day itself. */
  daysLeft: number;
  /** Seconds the runner entered as their goal, if any. */
  targetFinish: number | null;
}) {
  return (
    <Panel title="Race day">
      <dl className="pt-facts">
        <div>
          <dt>Date</dt>
          <dd>{dateLabel}</dd>
        </div>
        <div>
          <dt>Gun time</dt>
          <dd>{gunLabel}</dd>
        </div>
        {cutoffMinutes > 0 ? (
          <div>
            <dt>Cut-off</dt>
            <dd>{formatCutoff(cutoffMinutes)}</dd>
          </div>
        ) : null}
        {targetFinish ? (
          <div>
            <dt>Your target</dt>
            <dd>{formatDuration(targetFinish)}</dd>
          </div>
        ) : null}
      </dl>
      <p className="pt-muted-line">
        {daysLeft > 0 ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to go. ` : "Race day is today. "}
        Start and finish at {EVENT.startFinish}.
        {EVENT.schedulesProvisional ? " Times are provisional until the race handbook is published." : ""}
      </p>
    </Panel>
  );
}
