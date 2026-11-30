import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { BookingForm } from "./BookingForm";
import { addDays, dayString, parseDay, todayIn } from "@/lib/common";
import { dur } from "@/lib/format";
import { MAX_DAYS, SPECIES, validSpecies } from "@/lib/rules";
import { availability, types } from "@/lib/vet";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/book">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.bookTitle, description: d.meta.bookDesc, alternates: alternates(lang, "/book") };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function Book({ params, searchParams }: PageProps<"/[lang]/book">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.bk;
  const list = await types();
  const now = new Date();
  const today = todayIn(now);
  const chosen = list.find((x) => x.id === one(sp.type));
  const species = validSpecies(one(sp.species)) ? one(sp.species) : "DOG";
  const day = parseDay(one(sp.day));
  const wrongDay = chosen?.emergency && day && day.getTime() !== today.getTime();
  const slots = chosen && day && !wrongDay ? await availability({ typeId: chosen.id, species, day: dayString(day), now }) : null;
  const heading = day ? new Intl.DateTimeFormat(`${lang}-BE`, { dateStyle: "full", timeZone: "UTC" }).format(day) : "";
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <p className="mt-3 text-lg text-muted">{t.lead}</p>
      <form method="get" className="card mt-8 grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="type">{t.type}</label>
          <select id="type" name="type" className="field" defaultValue={chosen?.id ?? ""} required data-testid="pick-type"><option value="" disabled>—</option>{list.map((x) => <option key={x.id} value={x.id}>{pick(x, "name", lang)}</option>)}</select></div>
        <div><label className="label" htmlFor="species">{t.species}</label>
          <select id="species" name="species" className="field" defaultValue={species} data-testid="pick-species">{SPECIES.map((s) => <option key={s} value={s}>{d.species[s]}</option>)}</select></div>
        <div><label className="label" htmlFor="day">{t.day}</label><input id="day" name="day" type="date" className="field" min={dayString(today)} max={dayString(addDays(today, MAX_DAYS))} defaultValue={day ? dayString(day) : ""} required data-testid="pick-day" /></div>
        <div className="flex items-end"><button className="btn w-fit" data-testid="show-times">{t.show}</button></div>
      </form>
      {day && !chosen && <p className="err mt-4" role="alert" data-testid="pick-error">{t.pickOne}</p>}
      {wrongDay && <p className="err mt-4" role="alert" data-testid="emergency-today">{t.emergencyToday}</p>}
      {chosen && <p className="mt-4 font-bold" data-testid="visit-total">{t.summary.replace("{time}", dur(chosen.minutes, d.fmt)).replace("{price}", formatPrice(chosen.cents, lang))}</p>}
      {slots && day && chosen && (
        <section className="mt-6" aria-labelledby="times" data-testid="times">
          <h2 id="times" className="text-2xl">{t.times.replace("{day}", heading)}</h2>
          {slots.length === 0 ? <p className="mt-3 text-muted" data-testid="no-slots">{t.noSlots}</p> : <BookingForm lang={lang} typeId={chosen.id} species={species} day={dayString(day)} slots={slots.map((x) => x.minute)} t={t} errors={d.bkerr} />}
        </section>
      )}
    </div>
  );
}
