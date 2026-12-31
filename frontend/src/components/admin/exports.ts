import type { ApiAdminOverview, ApiPaymentAnalytics, ApiRunnerRegistration } from "@/lib/api";
import { downloadWorkbook, readSpreadsheetRows, type SheetSpec } from "@/lib/spreadsheet";

/** Excel downloads used by the Registrations, Reports, Revenue and Analytics sections (one implementation). */
export async function downloadRunnersWorkbook(runners: ApiRunnerRegistration[], fileName: string) {
  const rows = runners.map((r) => ({
    RegistrationNumber: r.registrationNumber,
    BibNumber: r.bibNumber ?? "Unassigned",
    FullName: r.fullName,
    Email: r.email,
    Phone: r.phone,
    Distance: r.distance,
    TShirtSize: r.tshirtSize,
    Club: r.runningClub ?? "",
    NetAmount: r.netAmount,
    RegisteredOn: r.createdAt ? new Date(r.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
    KitCollected: r.kitCollectedAt ? "Yes" : "Pending",
  }));
  await downloadWorkbook([{ name: "Runners", rows }], fileName);
}

export async function downloadTshirtWorkbook(overview: ApiAdminOverview) {
  const rows = overview.tshirtBreakdown.map((t) => ({ Size: t.size, Count: t.count }));
  await downloadWorkbook([{ name: "T-shirt sizes", rows }], "rajgir_marathon_tshirt_sizes.xlsx");
}

/** Template for the bulk bib upload. */
export async function downloadBibTemplate() {
  const sample = [
    { RegistrationNumber: "RJG-2027-21K-1001", RunnerName: "Example Runner", Distance: "21.1 KM", BibNumber: "21001" },
    { RegistrationNumber: "RJG-2027-10K-1003", RunnerName: "Example Runner", Distance: "10 KM", BibNumber: "10001" },
  ];
  await downloadWorkbook([{ name: "Bibs", rows: sample }], "rajgir_bib_allotment_template.xlsx");
}

/** Reads RegistrationNumber / BibNumber pairs from the first sheet of an uploaded .xlsx or .csv. */
export async function readBibRows(file: File): Promise<Array<{ registrationNumber: string; bibNumber: string }>> {
  const raw = await readSpreadsheetRows(file);
  const out: Array<{ registrationNumber: string; bibNumber: string }> = [];
  for (const row of raw) {
    const registrationNumber = String(row.RegistrationNumber ?? row.registrationNumber ?? row.regNumber ?? "").trim();
    const bibNumber = String(row.BibNumber ?? row.bibNumber ?? row.bib ?? "").trim();
    if (registrationNumber && bibNumber) out.push({ registrationNumber, bibNumber });
  }
  return out;
}

/** The figures of the Revenue / Analytics pages for the loaded range, one sheet per table. */
export async function downloadPaymentAnalyticsWorkbook(a: ApiPaymentAnalytics) {
  const sheets: SheetSpec[] = [];
  const add = (name: string, rows: Array<Record<string, string | number>>) => sheets.push({ name, rows });
  const t = a.totals;
  const s = a.stats;
  add("Summary", [
    { Metric: "Range", Value: `${a.range.from} to ${a.range.to} (IST)` },
    { Metric: "Collected (captured + refunded), INR", Value: t.collected },
    { Metric: "Captured, INR", Value: t.captured },
    { Metric: "Captured payments", Value: t.capturedCount },
    { Metric: "GST in captured, INR", Value: t.gst },
    { Metric: "Organiser revenue (excl. tourism pass-through), INR", Value: t.organiserRevenue },
    { Metric: "Organiser revenue excl. GST, INR", Value: t.organiserRevenueExGst },
    { Metric: "Tourism collected for partners, INR", Value: t.partnerPassThrough },
    { Metric: "Refunded, INR", Value: t.refunded },
    { Metric: "Refund rate, %", Value: t.refundRatePct },
    { Metric: "Pending, INR", Value: t.pending },
    { Metric: "Mean payment, INR", Value: s.mean },
    { Metric: "Median payment, INR", Value: s.median },
    { Metric: "Most common amount(s), INR", Value: s.modes.join(", ") },
    { Metric: "Minimum / maximum, INR", Value: `${s.min} / ${s.max}` },
    { Metric: "25th / 75th / 90th percentile, INR", Value: `${s.p25} / ${s.p75} / ${s.p90}` },
    { Metric: "Standard deviation, INR", Value: s.stdDev },
  ]);
  const series = (points: ApiPaymentAnalytics["series"]["monthly"]) =>
    points.map((p) => ({ Period: p.label, StartsOn: p.start, CapturedINR: p.revenue, Payments: p.count, LaterRefundedINR: p.refunded }));
  add("Monthly", series(a.series.monthly));
  add("Weekly", series(a.series.weekly));
  if (a.series.daily) add("Daily", series(a.series.daily));
  add("By source", a.bySource.map((r) => ({ Source: r.label, CapturedINR: r.amount, Payments: r.count, SharePct: r.share })));
  add("By method", a.byMethod.map((r) => ({ Method: r.label, CapturedINR: r.amount, Payments: r.count, SharePct: r.share })));
  add("Registrations", a.registrations.byCategory.map((r) => ({ Category: r.label, Race: r.title ?? "", PaidRegistrations: r.count, NetINR: r.net, SharePct: r.share })));
  await downloadWorkbook(sheets, `rajgir_payments_${a.range.from}_to_${a.range.to}.xlsx`);
}
