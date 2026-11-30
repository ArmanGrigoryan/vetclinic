import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { dur } from "@/lib/format";
import { types } from "@/lib/vet";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: { absolute: d.meta.homeTitle }, description: d.meta.homeDesc, alternates: alternates(lang), openGraph: { title: d.meta.homeTitle, description: d.meta.homeDesc } };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const h = d.home;
  const list = await types();
  const ld = { "@context": "https://schema.org", "@type": "VeterinaryCare", name: "De Linde vet clinic (demo)", description: d.meta.homeDesc, address: { "@type": "PostalAddress", streetAddress: "Demo street 1", postalCode: "9000", addressLocality: "Ghent", addressCountry: "BE" } };
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <section className="hero-vet">
        <div className="mx-auto max-w-6xl px-4 py-16 md:py-24">
          <p className="eyebrow">{h.kicker}</p>
          <h1 className="mt-3 max-w-3xl text-5xl md:text-7xl">{h.title}</h1>
          <p className="mt-6 max-w-xl text-lg">{h.lead}</p>
          <p className="mt-8"><Link href={`/${lang}/book`} className="btn btn-accent" data-testid="hero-book">{h.cta}</Link></p>
        </div>
      </section>
      <section className="mx-auto mt-12 max-w-6xl px-4" aria-labelledby="sv">
        <h2 id="sv" className="text-3xl">{h.servicesTitle}</h2>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {list.slice(0, 3).map((s) => <li key={s.id} className="card"><h3 className="text-xl">{pick(s, "name", lang)}</h3><p className="byline">{dur(s.minutes, d.fmt)}</p><p className="price mt-2">{formatPrice(s.cents, lang)}</p></li>)}
        </ul>
        <p className="mt-4"><Link href={`/${lang}/services`} className="underline">{d.nav.services} →</Link></p>
      </section>
      <section className="mx-auto my-12 grid max-w-6xl gap-4 px-4 md:grid-cols-2">
        <div className="card"><h2 className="text-3xl">{h.emergencyTitle}</h2><p className="mt-2">{h.emergency}</p></div>
        <div className="card"><h2 className="text-3xl">{h.rulesTitle}</h2><p className="mt-2">{h.rules}</p></div>
      </section>
    </div>
  );
}
