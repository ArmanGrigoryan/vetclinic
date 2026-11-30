import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { recallList } from "@/lib/vet";
import { requireUser } from "@/lib/session";
import { formatWhen } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Pets({ params }: PageProps<"/[lang]/admin/pets">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER", "STAFF"]);
  const d = await getDictionary(lang);
  const t = d.admin.pets;
  const rows = await recallList();
  return (
    <div>
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <p className="mt-3 text-muted">{t.lead}</p>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.none}</p> : (
        <table className="mt-6 w-full text-left" data-testid="pets">
          <caption className="sr-only">{t.title}</caption>
          <thead><tr className="border-b-2 border-line"><th scope="col" className="py-2">{t.name}</th><th scope="col">{t.owner}</th><th scope="col">{t.last}</th><th scope="col">{t.state}</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-line" data-testid="pet-row" data-name={p.name} data-state={p.state}>
                <th scope="row" className="py-2 font-bold">{p.name} <span className="byline">({d.species[p.species]})</span></th>
                <td>{p.customer.name}</td>
                <td>{p.lastVaccinatedAt ? formatWhen(p.lastVaccinatedAt, lang) : "—"}</td>
                <td><span className="chip">{t[p.state]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
