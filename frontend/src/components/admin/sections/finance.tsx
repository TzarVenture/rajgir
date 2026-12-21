"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LuArrowRight, LuBanknote, LuCircleDollarSign, LuClock, LuDownload, LuReceipt, LuRotateCcw, LuSigma, LuTrendingUp } from "react-icons/lu";
import type { ApiAdminOverview, ApiPaymentAnalytics } from "@/lib/api";
import { Button, EmptyState, StatCard } from "@/components/ui";
import { AdminTable, Panel, td } from "@/components/admin/shared";
import { downloadPaymentAnalyticsWorkbook } from "@/components/admin/exports";
import { MiniBarChart, MiniDonutChart } from "@/components/dashboard/overview/OverviewWidgets";
import { RangePicker } from "@/components/admin/finance/RangePicker";
import { TrendChart, type TrendSeries } from "@/components/admin/finance/TrendChart";
import { SERIES, SOURCE_COLORS, STATUS_COLORS, countCompact, inr, inrCompact, methodColor, plural, statusLabel } from "@/components/admin/finance/format";
import { comparisonCaption } from "@/lib/admin/analyticsRange";

/** /admin/revenue and /admin/analytics share one request: GET admin/payments/analytics for the URL's range. */

const loaded = (a: ApiPaymentAnalytics) => a.generatedAt !== "";

function trendSeries(a: ApiPaymentAnalytics): TrendSeries[] {
  return [
    ...(a.series.daily ? [{ key: "daily" as const, points: a.series.daily }] : []),
    { key: "weekly" as const, points: a.series.weekly },
    { key: "monthly" as const, points: a.series.monthly },
  ];
}

/** Monthly bars read best over long ranges, weekly over a quarter, daily over a month or less. */
const defaultGranularity = (a: ApiPaymentAnalytics) => (a.range.days <= 31 ? "daily" : a.range.days <= 120 ? "weekly" : "monthly");

function ExportButton({ analytics }: { analytics: ApiPaymentAnalytics }) {
  return (
    <Button type="button" size="sm" variant="secondary" icon={LuDownload} disabled={!loaded(analytics)} onClick={() => downloadPaymentAnalyticsWorkbook(analytics)}>
      Export .xlsx
    </Button>
  );
}

function NotLoaded() {
  return <EmptyState icon={LuBanknote} title="Figures are not available right now" description="The payment figures could not be loaded. Refresh the page to try again." />;
}

function Definitions({ children }: { children: ReactNode }) {
  return (
    <details className="rounded-xl border border-[#e6e6eb] bg-white px-4 py-3 text-sm text-charcoal-700">
      <summary className="cursor-pointer select-none font-semibold text-charcoal-900">How these figures are calculated</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[13px] leading-5">{children}</ul>
    </details>
  );
}

// ------------------------------------------------------------------------------------------------
// /admin/revenue
// ------------------------------------------------------------------------------------------------

export function RevenueSection({ analytics }: { analytics: ApiPaymentAnalytics }) {
  const a = analytics;
  if (!loaded(a)) return <NotLoaded />;
  const t = a.totals;
  const vs = comparisonCaption(a.range);
  const reg = a.registrations;

  return (
    <div className="space-y-6">
      <RangePicker path="/admin/revenue" range={a.range} actions={<ExportButton analytics={a} />} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Captured revenue"
          value={inr(t.captured)}
          icon={LuBanknote}
          delta={a.range.previous ? { value: a.change.captured, caption: vs } : undefined}
          hint={`${plural(t.capturedCount, "payment")} · ${inr(t.collected)} collected before refunds`}
        />
        <StatCard
          label="Organiser net revenue"
          value={inr(t.organiserRevenueExGst)}
          icon={LuCircleDollarSign}
          hint={`Excludes GST ${inr(t.gst)}${t.partnerPassThrough ? ` and ${inr(t.partnerPassThrough)} tourism held for partners` : ""}`}
        />
        <StatCard
          label="Refunded"
          value={inr(t.refunded)}
          icon={LuRotateCcw}
          delta={a.range.previous ? { value: a.change.refunded, caption: vs, goodWhen: "down" } : undefined}
          hint={`${t.refundRatePct}% of collected · ${plural(t.refundedCount, "payment")}`}
        />
        <StatCard label="Pending" value={inr(t.pending)} icon={LuClock} hint={`${plural(t.pendingCount, "payment")} not yet confirmed`} />
      </div>

      <TrendChart
        title="Captured revenue over time"
        subtitle="By the day each payment was made (India time). Refunded payments are excluded."
        series={trendSeries(a)}
        metric="revenue"
        formatValue={inr}
        formatAxis={inrCompact}
        defaultGranularity={defaultGranularity(a)}
        emptyText="No captured payments in this range."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <MiniDonutChart
          title="Revenue by source"
          centerLabel="Captured"
          formatValue={inrCompact}
          data={a.bySource.map((s) => ({ label: s.label, value: s.amount, color: SOURCE_COLORS[s.key] ?? SERIES.other }))}
          emptyText="No captured payments in this range."
        />
        <MiniBarChart
          title="Revenue by payment method"
          formatValue={inr}
          data={a.byMethod.map((m) => ({ label: m.label, value: m.amount, color: methodColor(m.label), hint: `${m.share}%` }))}
          emptyText="No captured payments in this range."
        />
      </div>

      <section className="space-y-3" aria-labelledby="reg-revenue">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="reg-revenue" className="font-barlow text-lg font-bold text-charcoal-900">Race registration revenue</h2>
            <p className="text-xs text-charcoal-600">Paid registrations in this range, from the registrations themselves (every registration, not a sample).</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Paid registrations" value={reg.count.toLocaleString("en-IN")} icon={LuReceipt} hint={`${inr(reg.net)} net`} />
          <StatCard label="Average per registration" value={inr(reg.averageNet)} icon={LuSigma} hint="Net, after coupons" />
          <StatCard label="Add-on sales" value={inr(reg.addOns)} icon={LuTrendingUp} hint="Hoodies, shuttles, meals and extras (included in net)" />
          <StatCard label="Coupon discounts" value={inr(reg.discounts)} hint="Already deducted from net" />
        </div>
        <AdminTable
          caption="Registration revenue by race category"
          columns={["Category", "Paid registrations", "Share of revenue", "Net revenue"]}
          isEmpty={reg.byCategory.length === 0}
          empty="No paid registrations in this range."
        >
          {reg.byCategory.map((c) => (
            <tr key={c.label}>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{c.label}</p>
                {c.title ? <p className="text-xs text-charcoal-500">{c.title}</p> : null}
              </td>
              <td className={`${td} tabular-nums`}>{c.count.toLocaleString("en-IN")}</td>
              <td className={`${td} tabular-nums`}>{c.share}%</td>
              <td className={`${td} font-semibold tabular-nums`}>{inr(c.net)}</td>
            </tr>
          ))}
        </AdminTable>
      </section>

      <Definitions>
        <li>
          <strong>Captured revenue</strong> is money received and kept, from the payments ledger (gateway and manually recorded payments). <strong>Collected</strong> also
          counts payments that were later refunded.
        </li>
        <li>
          <strong>Organiser revenue</strong> leaves out tourism bookings, which are collected on behalf of hotel and tour partners, and then removes the GST share.
        </li>
        <li>
          <strong>Race registration revenue</strong> comes from paid registrations (by payment date), so it can differ slightly from race-entry payments in the ledger,
          for example when a payment was recorded by hand.
        </li>
        <li>Change is compared with the same number of days immediately before the selected range. Days follow India time (IST).</li>
        <li>
          Individual payments and refunds are in{" "}
          <Link href="/admin/payments" className="font-semibold text-brand-red hover:underline">
            Payments
          </Link>
          ; distribution statistics (mean, median, mode) are in{" "}
          <Link href="/admin/analytics" className="font-semibold text-brand-red hover:underline">
            Analytics
          </Link>
          .
        </li>
      </Definitions>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// /admin/analytics
// ------------------------------------------------------------------------------------------------

function modeText(s: ApiPaymentAnalytics["stats"]): { value: string; hint: string } {
  if (s.modes.length === 0) return { value: "—", hint: "No payments" };
  if (s.modes.length === 1) return { value: inr(s.modes[0]), hint: `${plural(s.modeCount, "payment")} of this amount` };
  return { value: s.modes.map((m) => inrCompact(m)).join(" / "), hint: `Tied: ${plural(s.modeCount, "payment")} each` };
}

export function AnalyticsSection({ analytics, overview }: { analytics: ApiPaymentAnalytics; overview: ApiAdminOverview }) {
  const a = analytics;
  const s = a.stats;
  const mode = modeText(s);
  const totalRunners = overview.totalRunners;

  return (
    <div className="space-y-6">
      {loaded(a) ? (
        <>
          <RangePicker path="/admin/analytics" range={a.range} actions={<ExportButton analytics={a} />} />

          <section className="space-y-3" aria-labelledby="payment-stats">
            <div>
              <h2 id="payment-stats" className="font-barlow text-lg font-bold text-charcoal-900">Payment size</h2>
              <p className="text-xs text-charcoal-600">Across {s.count.toLocaleString("en-IN")} captured payments in this range (all sources).</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Captured payments"
                value={s.count.toLocaleString("en-IN")}
                icon={LuReceipt}
                delta={a.range.previous ? { value: a.change.capturedCount, caption: comparisonCaption(a.range) } : undefined}
              />
              <StatCard label="Average (mean)" value={inr(Math.round(s.mean))} icon={LuSigma} hint="Total captured ÷ number of payments" />
              <StatCard label="Median" value={inr(Math.round(s.median))} hint="Half of all payments are at or below this" />
              <StatCard label="Most common (mode)" value={mode.value} hint={mode.hint} />
              <StatCard label="Smallest – largest" value={s.count ? `${inrCompact(s.min)} – ${inrCompact(s.max)}` : "—"} hint={s.count ? `${inr(s.min)} to ${inr(s.max)}` : undefined} />
              <StatCard
                label="Middle 50% (P25–P75)"
                value={s.count ? `${inrCompact(s.p25)} – ${inrCompact(s.p75)}` : "—"}
                hint={s.count ? `90% of payments are at or below ${inr(Math.round(s.p90))}` : undefined}
              />
              <StatCard label="Standard deviation" value={inr(Math.round(s.stdDev))} hint="How spread out payment amounts are" />
              <StatCard
                label="Refund rate"
                value={`${a.totals.refundRatePct}%`}
                icon={LuRotateCcw}
                hint={`${a.totals.refundedCount.toLocaleString("en-IN")} of ${plural(a.totals.capturedCount + a.totals.refundedCount, "payment")} refunded; rate is by amount`}
              />
            </div>
          </section>

          <TrendChart
            title="Payments over time"
            subtitle="Number of captured payments, by the day they were made (India time)."
            series={trendSeries(a)}
            metric="count"
            formatValue={(n) => n.toLocaleString("en-IN")}
            formatAxis={countCompact}
            defaultGranularity={defaultGranularity(a)}
            emptyText="No captured payments in this range."
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <MiniBarChart
              title="Payments by status"
              data={a.byStatus.map((x) => ({ label: statusLabel(x.status), value: x.count, color: STATUS_COLORS[x.status] ?? SERIES.other, hint: inrCompact(x.amount) }))}
              emptyText="No payments in this range."
            />
            <MiniBarChart
              title="Captured revenue by race category (ledger)"
              formatValue={inr}
              data={a.byCategory.map((c) => ({ label: c.label, value: c.amount, color: SERIES.blue, hint: plural(c.count, "payment") }))}
              emptyText="No race-entry payments in this range."
            />
          </div>
        </>
      ) : (
        <NotLoaded />
      )}

      <section className="space-y-3" aria-labelledby="registration-mix">
        <div>
          <h2 id="registration-mix" className="font-barlow text-lg font-bold text-charcoal-900">Registration mix</h2>
          <p className="text-xs text-charcoal-600">All {totalRunners.toLocaleString("en-IN")} registrations to date (not filtered by the date range).</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <MiniBarChart
            title="Registrations by race category"
            data={overview.categoryBreakdown
              .slice()
              .sort((x, y) => y.count - x.count)
              .map((c) => ({
                label: c.distance,
                value: c.count,
                color: SERIES.blue,
                hint: totalRunners > 0 ? `${Math.round((c.count / totalRunners) * 100)}%` : undefined,
              }))}
            emptyText="No registrations yet."
          />
          <Panel title="T-shirt sizes (for kit procurement)" action={<Link href="/admin/reports" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline">Download <LuArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}>
            <div className="p-5">
              {overview.tshirtBreakdown.length === 0 ? (
                <p className="text-sm text-charcoal-500">No registrations yet.</p>
              ) : (
                <AdminTable caption="Registrations by T-shirt size" columns={["Size", "Runners", "Share"]} isEmpty={false} empty="">
                  {sortSizes(overview.tshirtBreakdown).map((t) => (
                    <tr key={t.size}>
                      <td className={`${td} font-semibold text-charcoal-900`}>{t.size}</td>
                      <td className={`${td} tabular-nums`}>{t.count.toLocaleString("en-IN")}</td>
                      <td className={`${td} tabular-nums`}>{totalRunners > 0 ? `${Math.round((t.count / totalRunners) * 100)}%` : "—"}</td>
                    </tr>
                  ))}
                </AdminTable>
              )}
            </div>
          </Panel>
        </div>
      </section>

      {loaded(a) ? (
        <Definitions>
          <li>Statistics describe captured payments only (refunded and pending payments are left out), across race entries, expo stalls and tourism.</li>
          <li>
            The <strong>median</strong> and percentiles interpolate between neighbouring payments; the <strong>mode</strong> lists every amount tied for most common.
          </li>
          <li>Standard deviation is the population standard deviation of payment amounts.</li>
          <li>
            Money totals and trends are in{" "}
            <Link href="/admin/revenue" className="font-semibold text-brand-red hover:underline">
              Revenue
            </Link>
            .
          </li>
        </Definitions>
      ) : null}
    </div>
  );
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL"];
/** Garment order (XS, S, M, L, XL...) instead of alphabetical; unknown sizes go last. */
function sortSizes<T extends { size: string }>(rows: T[]): T[] {
  const rank = (s: string) => {
    const i = SIZE_ORDER.indexOf(s.toUpperCase());
    return i === -1 ? SIZE_ORDER.length : i;
  };
  return rows.slice().sort((x, y) => rank(x.size) - rank(y.size) || x.size.localeCompare(y.size));
}
