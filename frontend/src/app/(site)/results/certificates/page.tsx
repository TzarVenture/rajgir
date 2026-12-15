import type { Metadata } from "next";
import { EmptyNote, PublicPage } from "@/components/content/PublicPage";
import { ResultSearchForm, ResultsTable } from "@/components/content/ResultsTable";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Certificates | Results | Rajgir Marathon 2027",
  description: "Find your official result and print your finisher certificate.",
};

/** Search every published race by name or bib; each result links to the runner's page with the certificate. */
export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim().slice(0, 60) : "";
  const res = q.length >= 2 ? await api.content.searchResults(q) : null;
  const results = res?.success ? (res.data?.results ?? []) : null;

  return (
    <PublicPage
      crumbs={[{ label: "Home", href: "/" }, { label: "Results", href: "/results" }, { label: "Certificates" }]}
      title="Find your result"
      description="Search by your name or bib number, open your result and print your finisher certificate. Signed-in runners also find it on their dashboard."
    >
      <ResultSearchForm action="/results/certificates" defaultValue={q} />
      {q.length === 1 ? <EmptyNote>Type at least two letters or your bib number.</EmptyNote> : null}
      {res && !res.success ? <EmptyNote>Search is not available right now. Please try again in a moment.</EmptyNote> : null}
      {results && results.length === 0 ? <EmptyNote>No published result matches “{q}”. Results appear here once the organisers publish your race.</EmptyNote> : null}
      {results && results.length > 0 ? (
        <div className="space-y-2">
          <ResultsTable results={results} showRace />
          {results.length >= 25 ? <p className="text-sm text-charcoal-500">Showing the first 25 matches. Add more of the name, or search by bib.</p> : null}
        </div>
      ) : null}
    </PublicPage>
  );
}
