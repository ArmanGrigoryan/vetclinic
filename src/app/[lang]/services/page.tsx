import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { dur } from "@/lib/format";
import { types } from "@/lib/vet";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/services">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.servicesTitle, description: d.meta.servicesDesc, alternates: alternates(lang, "/services") };
}

export default async function Services({ params }: PageProps<"/[lang]/services">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const t = d.sv;
  const list = await types();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <p className="mt-3 text-lg text-muted">{t.lead}</p>
      <ul className="mt-8 grid gap-4" data-testid="types">
        {list.map((s) => (
          <li key={s.id} className="card" data-testid="type" data-slug={s.slug}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl">{pick(s, "name", lang)}</h2>
              <Link className="btn btn-ghost !min-h-[38px] !px-4" href={`/${lang}/book?type=${s.id}`}>{t.book}</Link>
            </div>
            <p className="mt-2">{t.duration} {dur(s.minutes, d.fmt)} · {t.price} {formatPrice(s.cents, lang)}</p>
            <p className="byline mt-1">{[s.needsSurgery && t.surgery, s.isVaccination && t.vaccination, s.emergency && t.emergency].filter(Boolean).join(" · ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
