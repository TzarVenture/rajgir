import { ApplicationStatus } from "@/components/dashboard/influencer/ApplicationStatus";
import { InfluencerLoadProblem } from "@/components/dashboard/influencer/InfluencerLoadProblem";
import { PayoutDetails } from "@/components/dashboard/influencer/PayoutDetails";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/event";
import { getInfluencerDashboardContext } from "@/lib/influencerDashboard";

export const metadata = { title: "Payout and payments | Rajgir Marathon 2027" };

export default async function InfluencerPaymentsPage() {
  const { ctx, load, data } = await getInfluencerDashboardContext("/dashboard/influencer/payments");
  if (!data || !ctx) return <InfluencerLoadProblem load={load} />;

  const [payout, history] = await Promise.all([api.influencers.payoutDetails(ctx), api.influencers.payments(ctx)]);
  const details = payout.data?.details ?? null;
  const payments = history.data?.payments ?? [];

  return (
    <div className="max-w-4xl space-y-6">
      <DashboardHeading title="Payout and payments" subtitle="Tell the organisers where to pay you, and see every payment they made." />
      {data.approved ? null : <ApplicationStatus status={data.status} reason={data.inf.statusReason} />}

      <SectionCard title="Payment details" description="Only the organisers' administrators see these. They pay you by UPI or bank transfer.">
        {!payout.data ? (
          <Notice tone="error">{payout.error ?? "We could not load your payment details. Refresh the page to try again."}</Notice>
        ) : (
          <PayoutDetails saved={details} locked={data.status === "removed"} />
        )}
      </SectionCard>

      <SectionCard title="Payment history" description={history.data ? `Total received: ${formatINR(history.data.total)}` : undefined}>
        {!history.data ? (
          <Notice tone="error">{history.error ?? "We could not load your payments. Refresh the page to try again."}</Notice>
        ) : payments.length ? (
          <ul className="divide-y divide-charcoal-200">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <div className="min-w-0">
                  <p className={`font-semibold ${p.cancelledAt ? "text-charcoal-500 line-through" : "text-charcoal-900"}`}>{formatINR(p.amount)}</p>
                  <p className="break-all text-charcoal-600">
                    {p.method === "UPI" ? "UPI" : "Bank transfer"}, reference <span className="font-mono">{p.reference}</span>
                  </p>
                  {p.note ? <p className="text-charcoal-600">{p.note}</p> : null}
                  {p.cancelledAt ? <p className="text-charcoal-600">Record cancelled: {p.cancelReason}</p> : null}
                </div>
                <div className="flex items-center gap-2 text-charcoal-600">
                  {p.cancelledAt ? <Badge tone="neutral">Cancelled</Badge> : <Badge tone="success">Paid</Badge>}
                  {formatDate(p.paidOn)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-charcoal-600">No payments yet. Each payment appears here once the organisers record it.</p>
        )}
      </SectionCard>
    </div>
  );
}
