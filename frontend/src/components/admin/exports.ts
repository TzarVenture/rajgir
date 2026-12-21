import * as XLSX from "xlsx";
import type { ApiAdminOverview, ApiPaymentAnalytics, ApiRunnerRegistration } from "@/lib/api";

/** Excel downloads used by the Registrations, Reports, Revenue and Analytics sections (one implementation). */
export function downloadRunnersWorkbook(runners: ApiRunnerRegistration[], fileName: string) {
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
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Runners");
  XLSX.writeFile(book, fileName);
}

export function downloadTshirtWorkbook(overview: ApiAdminOverview) {
  const sheet = XLSX.utils.json_to_sheet(overview.tshirtBreakdown.map((t) => ({ Size: t.size, Count: t.count })));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "T-shirt sizes");
  XLSX.writeFile(book, "rajgir_marathon_tshirt_sizes.xlsx");
}

/** Template for the bulk bib upload. */
export function downloadBibTemplate() {
  const sample = [
    { RegistrationNumber: "RJG-2027-21K-1001", RunnerName: "Example Runner", Distance: "21.1 KM", BibNumber: "21001" },
    { RegistrationNumber: "RJG-2027-10K-1003", RunnerName: "Example Runner", Distance: "10 KM", BibNumber: "10001" },
  ];
  const sheet = XLSX.utils.json_to_sheet(sample);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Bibs");
  XLSX.writeFile(book, "rajgir_bib_allotment_template.xlsx");
}

/** Reads RegistrationNumber / BibNumber pairs from the first sheet of an uploaded .xlsx or .csv. */
export async function readBibRows(file: File): Promise<Array<{ registrationNumber: string; bibNumber: string }>> {
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const out: Array<{ registrationNumber: string; bibNumber: string }> = [];
  for (const row of raw) {
    const registrationNumber = String(row.RegistrationNumber ?? row.registrationNumber ?? row.regNumber ?? "").trim();
    const bibNumber = String(row.BibNumber ?? row.bibNumber ?? row.bib ?? "").trim();
    if (registrationNumber && bibNumber) out.push({ registrationNumber, bibNumber });
  }
  return out;
}

/** The figures of the Revenue / Analytics pages for the loaded range, one sheet per table. */
export function downloadPaymentAnalyticsWorkbook(a: ApiPaymentAnalytics) {
  const book = XLSX.utils.book_new();
  const add = (name: string, rows: Array<Record<string, string | number>>) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: "No data in this range" }]), name);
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
  XLSX.writeFile(book, `rajgir_payments_${a.range.from}_to_${a.range.to}.xlsx`);
}
