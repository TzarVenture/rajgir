import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LuPaperclip } from "react-icons/lu";
import { PublicPage } from "@/components/content/PublicPage";
import { api } from "@/lib/api";
import { formatDate, paragraphs } from "@/lib/content/format";

type Params = { params: Promise<{ slug: string }> };

const load = async (slug: string) => (/^[a-z0-9-]{1,140}$/.test(slug) ? api.content.press(slug) : null);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const res = await load((await params).slug);
  const p = res?.success ? res.data : null;
  if (!p) return { title: "Press Release | Rajgir Marathon 2027" };
  return {
    title: `${p.title} | Rajgir Marathon 2027`,
    description: p.summary,
    openGraph: { title: p.title, description: p.summary, type: "article", publishedTime: p.publishedAt ?? undefined, images: p.coverUrl ? [p.coverUrl] : undefined },
  };
}

export default async function PressReleasePage({ params }: Params) {
  const res = await load((await params).slug);
  if (!res || res.statusCode === 404) notFound();
  const p = res.success ? res.data : null;
  if (!p) throw new Error(res.error ?? "Could not load the press release.");

  return (
    <PublicPage crumbs={[{ label: "Home", href: "/" }, { label: "Media", href: "/media" }, { label: "Press Releases", href: "/media/press-releases" }, { label: p.title }]} title="Press Release">
      <article className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
        {p.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.coverUrl} alt="" className="aspect-[16/9] w-full object-cover" />
        ) : null}
        <div className="space-y-5 p-5 sm:p-8">
          <header className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-500">
              <time dateTime={p.publishedAt ?? undefined}>{formatDate(p.publishedAt)}</time>
            </p>
            <h2 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-4xl">{p.title}</h2>
            <p className="text-base font-semibold leading-relaxed text-charcoal-700 sm:text-lg">{p.summary}</p>
          </header>
          <div className="space-y-4 text-base leading-relaxed text-charcoal-800">
            {paragraphs(p.body).map((para, i) => (
              <p key={i} className="whitespace-pre-line">
                {para}
              </p>
            ))}
          </div>
          {p.attachmentUrl ? (
            <a href={p.attachmentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-btn border border-charcoal-300 px-4 py-2.5 text-sm font-semibold text-charcoal-800 hover:bg-charcoal-50">
              <LuPaperclip className="h-4 w-4" aria-hidden />
              {p.attachmentName ?? "Download attachment"}
            </a>
          ) : null}
        </div>
      </article>

      {p.more.length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-barlow text-xl font-bold uppercase text-charcoal-900">More press releases</h2>
          <ul className="divide-y divide-charcoal-200 rounded-card border border-charcoal-200 bg-white">
            {p.more.map((m) => (
              <li key={m.slug}>
                <Link href={`/media/press-releases/${m.slug}`} className="flex flex-col gap-0.5 px-4 py-3 hover:bg-charcoal-50 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <span className="font-semibold text-charcoal-900">{m.title}</span>
                  <span className="shrink-0 text-xs text-charcoal-500">{formatDate(m.publishedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PublicPage>
  );
}
