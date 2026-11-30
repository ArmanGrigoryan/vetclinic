import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { saveTypeAction, typeActiveAction } from "../actions";
import { Flash } from "@/components/Flash";
import { types } from "@/lib/vet";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type Row = { nameEn: string; nameNl: string; nameFr: string; minutes: number; cents: number; needsSurgery: boolean; isVaccination: boolean; emergency: boolean };

export default async function TypesAdmin({ params, searchParams }: PageProps<"/[lang]/admin/types">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.ty;
  const rows = await types(true);
  const fields = (s?: Row, p = "") => (
    <div className="grid gap-3 sm:grid-cols-5">
      {(["nameEn", "nameNl", "nameFr"] as const).map((k) => <div key={k}><label className="label" htmlFor={`${p}${k}`}>{t[k]}</label><input id={`${p}${k}`} name={k} className="field" required minLength={2} maxLength={60} defaultValue={s?.[k]} /></div>)}
      <div><label className="label" htmlFor={`${p}min`}>{t.minutes}</label><input id={`${p}min`} name="minutes" type="number" min={10} max={180} step={5} className="field" required defaultValue={s?.minutes ?? 20} /></div>
      <div><label className="label" htmlFor={`${p}price`}>{t.price}</label><input id={`${p}price`} name="price" inputMode="decimal" className="field" required defaultValue={s ? (s.cents / 100).toFixed(2) : ""} /></div>
      <label className="check-row sm:col-span-2"><input type="checkbox" name="needsSurgery" defaultChecked={s?.needsSurgery} /><span>{t.needsSurgery}</span></label>
      <label className="check-row sm:col-span-2"><input type="checkbox" name="isVaccination" defaultChecked={s?.isVaccination} /><span>{t.isVaccination}</span></label>
      <label className="check-row sm:col-span-2"><input type="checkbox" name="emergency" defaultChecked={s?.emergency} data-testid={`${p}emergency`} /><span>{t.emergency}</span></label>
    </div>
  );
  return (
    <div>
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.done} />
      <ul className="mt-6 grid gap-3" data-testid="types-admin">
        {rows.map((s) => (
          <li key={s.id} className="card" data-testid="type-row" data-slug={s.slug} data-active={s.active ? "1" : "0"}>
            <form action={saveTypeAction.bind(null, lang, s.id)} className="grid gap-3">{fields(s, `${s.slug}-`)}<button className="btn w-fit !min-h-[38px]" data-testid="type-save">{d.admin.save}</button></form>
            <form action={typeActiveAction.bind(null, lang, s.id, !s.active)} className="mt-2"><button className="btn btn-ghost !min-h-[34px] !px-3" data-testid="type-toggle">{s.active ? t.hide : t.show}</button></form>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-2xl">{t.new}</h2>
      <form action={saveTypeAction.bind(null, lang, null)} className="card mt-3 grid gap-3">{fields(undefined, "new-")}<button className="btn w-fit" data-testid="type-create">{t.new}</button></form>
    </div>
  );
}
