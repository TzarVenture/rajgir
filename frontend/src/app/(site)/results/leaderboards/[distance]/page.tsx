import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyNote, Pager, PublicPage, pageParam } from "@/components/content/PublicPage";
import { ResultSearchForm, ResultsTable } from "@/components/content/ResultsTable";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/content/format";

type Search = { gender?: string; ageCategory?: string; q?: string; page?: string };
type Props = { params: Promise<{ distance: string }>; searchParams: Promise<Search> };

const clean = (v: string | undefined, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const distance = decodeURIComponent((await params).distance).toUpperCase();
  return { title: `${distance} Leaderboard | Results | Rajgir Marathon 2027`, description: `Official ${distance} results: overall, gender and age-group rankings.` };
}

/** One race's official results with gender / age-group filters and name or bib search. */
export default async function LeaderboardPage({ params, searchParams }: Props) {
  const distance = decodeURIComponent((await params).distance).slice(0, 32);
  const sp = await searchParams;
  const gender = sp.gender === "M" || sp.gender === "F" ? sp.gender : undefined;
  const ageCategory = clean(sp.ageCategory, 24) || undefined;
  const q = clean(sp.q, 60);
  const page = pageParam(sp.page);

  const res = await api.content.leaderboard(distance, { gender, ageCategory, q: q || undefined, page });
  if (res.statusCode === 404) notFound();
  const board = res.success ? res.data : null;
  if (!board) {
    return (
      <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Leaderboards", href: "/results/leaderboards" }, { label: distance }]} title={`${distance} results`}>
        <EmptyNote>Results could not be loaded right now. Please try again in a moment.</EmptyNote>
      </PublicPage>
    );
  }

  const base = `/results/leaderboards/${encodeURIComponent(distance.toLowerCase())}`;
  const href = (next: Partial<Search>) => {
    const p = new URLSearchParams();
    const merged = { gender, ageCategory, q: q || undefined, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v));
    const qs = p.toString();
    return `${base}${qs ? `?${qs}` : ""}`;
  };
  const chip = (label: string, target: Partial<Search>, active: boolean) => (
    <Link
      key={label}
      href={href({ ...target, page: undefined })}
      aria-current={active ? "true" : undefined}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`}
    >
      {label}
    </Link>
  );
  const rank = ageCategory ? "categoryRank" : gender ? "genderRank" : "overallRank";

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Leaderboards", href: "/results/leaderboards" }, { label: board.race.distance }]}
      title={`${board.race.distance} results`}
      description={`${board.race.title}${board.race.publishedAt ? ` · published ${formatDate(board.race.publishedAt)}` : ""}`}
      wide
    >
      {board.race.note ? <Notice tone="info">{board.race.note}</Notice> : null}
      <div className="space-y-3">
        <nav aria-label="Filter by gender" className="flex flex-wrap gap-2">
          {chip("Overall", { gender: undefined, ageCategory: undefined }, !gender && !ageCategory)}
          {chip("Men", { gender: "M", ageCategory: undefined }, gender === "M" && !ageCategory)}
          {chip("Women", { gender: "F", ageCategory: undefined }, gender === "F" && !ageCategory)}
        </nav>
        {board.ageCategories.length > 0 ? (
          <nav aria-label="Filter by age group" className="flex flex-wrap gap-2">
            {board.ageCategories.map((c) => chip(c, { ageCategory: c, gender: undefined }, ageCategory === c))}
          </nav>
        ) : null}
        <ResultSearchForm action={base} defaultValue={q} hidden={{ gender, ageCategory }} />
      </div>

      <p className="text-sm text-charcoal-500">
        {board.total.toLocaleString("en-IN")} {q ? "matching " : ""}runners{ageCategory ? ` in ${ageCategory}` : gender ? (gender === "M" ? " (men)" : " (women)") : ""}. Positions use chip (net) time.
      </p>
      {board.results.length === 0 ? <EmptyNote>No runners match.</EmptyNote> : <ResultsTable results={board.results} rank={rank} />}
      <Pager page={board.page} total={board.total} pageSize={board.pageSize} href={(p) => href({ page: p > 1 ? String(p) : undefined })} />
    </PublicPage>
  );
}
