import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { stats } from "@/lib/vet";
import { requireUser } from "@/lib/session";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;
  const s = await stats();
  const cards: [string, string, string][] = [
    [t.today, String(s.today), "stat-today"], [t.upcoming, String(s.upcoming), "stat-upcoming"], [t.emergencies, String(s.emergencies), "stat-emergencies"], [t.month, formatPrice(s.monthCents, lang), "stat-month"],
  ];
  return (
    <div>
      <AutoRefresh seconds={20} />
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      {sp.forbidden && <p className="err mt-3" role="alert">{d.admin.forbidden}</p>}
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, id]) => <div key={id} className="card"><dt className="kicker">{label}</dt><dd className="big-num mt-1" data-testid={id}>{value}</dd></div>)}
      </dl>
    </div>
  );
}
