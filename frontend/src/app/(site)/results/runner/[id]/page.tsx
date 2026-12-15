import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/content/PublicPage";
import { ResultCertificate } from "@/components/content/ResultCertificate";
import { api } from "@/lib/api";
import { RESULT_STATUS_LABEL, distanceSlug } from "@/lib/content/format";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const load = async (id: string) => (UUID.test(id) ? api.content.result(id) : null);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const res = await load((await params).id);
  const r = res?.success ? res.data : null;
  if (!r) return { title: "Result | Rajgir Marathon 2027" };
  return {
    title: `${r.name} · ${r.distance} | Results | Rajgir Marathon 2027`,
    description: r.status === "FINISHED" ? `${r.name} finished the ${r.distance} in ${r.netTime ?? r.gunTime}.` : `${r.name}: ${RESULT_STATUS_LABEL[r.status]}.`,
    robots: { index: false },
  };
}

/** One runner's official result, splits and (for finishers) the printable certificate. */
export default async function RunnerResultPage({ params }: Params) {
  const res = await load((await params).id);
  if (!res || res.statusCode === 404) notFound();
  const r = res.success ? res.data : null;
  if (!r) throw new Error(res.error ?? "Could not load the result.");
  const finished = r.status === "FINISHED";

  const stats = [
    { label: "Net (chip) time", value: r.netTime },
    { label: "Gun time", value: r.gunTime },
    { label: "Overall", value: r.overallRank ? `${r.overallRank} of ${r.finishers.toLocaleString("en-IN")}` : null },
    { label: r.gender === "F" ? "Women" : r.gender === "M" ? "Men" : "Gender", value: r.genderRank ? `${r.genderRank}` : null },
    { label: r.ageCategory ?? "Age group", value: r.categoryRank ? `${r.categoryRank}` : null },
  ];

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: r.distance, href: `/results/leaderboards/${distanceSlug(r.distance)}` }, { label: r.name }]}
      title={r.name}
      description={`${r.raceTitle}${r.bib ? ` · Bib ${r.bib}` : ""}`}
    >
      <section className="rounded-card border border-charcoal-200 bg-white p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wider text-charcoal-500">{finished ? "Official result" : RESULT_STATUS_LABEL[r.status]}</p>
        {finished ? (
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg bg-surface-soft px-3 py-3">
                <dt className="text-xs font-semibold text-charcoal-500">{s.label}</dt>
                <dd className="mt-0.5 font-barlow text-2xl font-bold tabular-nums text-charcoal-900">{s.value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-2 text-sm text-charcoal-700">This runner has no finishing time for this race. If you think this is wrong, contact the organisers through the help desk.</p>
        )}
      </section>

      {r.splits.length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-barlow text-xl font-bold uppercase text-charcoal-900">Splits</h2>
          <div className="overflow-x-auto rounded-card border border-charcoal-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Checkpoint</th>
                  <th scope="col" className="px-4 py-3">Distance</th>
                  <th scope="col" className="px-4 py-3">Elapsed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {r.splits.map((s, i) => (
                  <tr key={`${s.label}-${i}`}>
                    <td className="px-4 py-3 font-semibold">{s.label || `Split ${i + 1}`}</td>
                    <td className="px-4 py-3 tabular-nums">{s.distanceKm !== null ? `${s.distanceKm} km` : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{s.elapsed ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {finished ? <ResultCertificate result={r} /> : null}

      <p className="text-sm text-charcoal-600">
        <Link href="/results/certificates" className="font-semibold text-brand-red hover:underline">
          Find another runner
        </Link>
        {r.bib ? (
          <>
            {" · "}
            <Link href={`/results/photos?q=${encodeURIComponent(r.bib)}`} className="font-semibold text-brand-red hover:underline">
              Race photos for bib {r.bib}
            </Link>
          </>
        ) : null}
      </p>
    </PublicPage>
  );
}
