import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createRoomAction, createVetAction, removeTimeOffAction, roomActiveAction, roomSurgeryAction, timeOffAction, vetActiveAction, vetSpeciesAction, workDaysAction } from "../actions";
import { Flash } from "@/components/Flash";
import { brusselsInput, formatMinute } from "@/lib/common";
import { db } from "@/lib/db";
import { SPECIES } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { formatWhen } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Team({ params, searchParams }: PageProps<"/[lang]/admin/team">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.tm;
  const now = new Date();
  const [list, rooms] = await Promise.all([
    db.vet.findMany({ orderBy: { name: "asc" }, include: { species: true, days: true, timeOff: { where: { endsAt: { gt: now } }, orderBy: { startsAt: "asc" } } } }),
    db.room.findMany({ orderBy: { name: "asc" } }),
  ]);
  const btn = "btn btn-ghost !min-h-[34px] !px-3";
  const speciesBoxes = (have: string[]) => SPECIES.map((s) => <label key={s} className="check-row"><input type="checkbox" name="species" value={s} defaultChecked={have.includes(s)} data-species={s} /><span>{d.species[s]}</span></label>);
  return (
    <div>
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.done} />
      <h2 className="mt-6 text-3xl">{t.vets}</h2>
      <ul className="mt-4 grid gap-6" data-testid="vets-admin">
        {list.map((v) => (
          <li key={v.id} className="card" data-testid="vet-row" data-name={v.name} data-active={v.active ? "1" : "0"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-2xl">{v.name}</h3>
              <form action={vetActiveAction.bind(null, lang, v.id, !v.active)}><button className={btn} data-testid="toggle-vet">{v.active ? t.hide : t.show}</button></form>
            </div>
            <form action={vetSpeciesAction.bind(null, lang, v.id)} className="mt-4 grid gap-2">
              <p className="font-bold">{t.species}</p>
              <div className="grid gap-2 sm:grid-cols-3">{speciesBoxes(v.species.map((x) => x.species))}</div>
              <button className="btn btn-ghost w-fit !min-h-[38px]" data-testid="save-species">{t.saveSpecies}</button>
            </form>
            <form action={workDaysAction.bind(null, lang, v.id)} className="mt-6 grid gap-2">
              <p className="font-bold">{t.hours}</p>
              <p className="text-sm text-muted">{t.hint}</p>
              {[1, 2, 3, 4, 5, 6, 7].map((w) => {
                const r = v.days.find((x) => x.weekday === w);
                const f = (k: string, val: number | null | undefined, label: string) => <div key={k}><label className="sr-only" htmlFor={`${v.slug}-${k}${w}`}>{d.day[String(w) as "1"]} {label}</label><input id={`${v.slug}-${k}${w}`} name={`${k}${w}`} className="field" placeholder={label} defaultValue={val == null ? "" : formatMinute(val)} maxLength={5} data-testid={`${k}${w}`} /></div>;
                return <div key={w} className="grid grid-cols-[6rem_repeat(4,minmax(0,1fr))] items-center gap-2"><span className="font-bold">{d.day[String(w) as "1"]}</span>{f("s", r?.startMin, t.start)}{f("e", r?.endMin, t.end)}{f("bs", r?.breakStart, t.breakFrom)}{f("be", r?.breakEnd, t.breakTo)}</div>;
              })}
              <button className="btn w-fit" data-testid="save-hours">{d.admin.save}</button>
            </form>
            <h4 className="mt-6 text-xl">{t.timeOff}</h4>
            <ul className="mt-2 grid gap-2">{v.timeOff.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2" data-testid="timeoff-row"><span>{formatWhen(o.startsAt, lang)} → {formatWhen(o.endsAt, lang)}{o.reason ? ` · ${o.reason}` : ""}</span><form action={removeTimeOffAction.bind(null, lang, o.id)}><button className={btn}>{t.remove}</button></form></li>
            ))}</ul>
            <form action={timeOffAction.bind(null, lang, v.id)} className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end">
              <div><label className="label" htmlFor={`${v.slug}-from`}>{t.from}</label><input id={`${v.slug}-from`} name="from" type="datetime-local" className="field" required defaultValue={brusselsInput(now).slice(0, 11) + "09:00"} data-testid="off-from" /></div>
              <div><label className="label" htmlFor={`${v.slug}-to`}>{t.to}</label><input id={`${v.slug}-to`} name="to" type="datetime-local" className="field" required defaultValue={brusselsInput(now).slice(0, 11) + "18:00"} data-testid="off-to" /></div>
              <div><label className="label" htmlFor={`${v.slug}-reason`}>{t.reason}</label><input id={`${v.slug}-reason`} name="reason" className="field" maxLength={80} /></div>
              <button className="btn" data-testid="add-off">{t.addOff}</button>
            </form>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-2xl">{t.addVet}</h2>
      <form action={createVetAction.bind(null, lang)} className="card mt-3 grid gap-3">
        <div><label className="label" htmlFor="new-vet">{t.name}</label><input id="new-vet" name="name" className="field" required minLength={2} maxLength={80} /></div>
        <div className="grid gap-2 sm:grid-cols-3">{speciesBoxes([])}</div>
        <button className="btn w-fit" data-testid="create-vet">{t.addVet}</button>
      </form>

      <h2 className="mt-12 text-3xl">{t.rooms}</h2>
      <ul className="mt-4 grid gap-3" data-testid="rooms">
        {rooms.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-center justify-between gap-3 !py-3" data-testid="room-row" data-name={r.name} data-active={r.active ? "1" : "0"} data-surgery={r.surgery ? "1" : "0"}>
            <span className="font-bold">{r.name}{r.surgery ? " · OR" : ""}</span>
            <div className="flex gap-2">
              <form action={roomSurgeryAction.bind(null, lang, r.id, !r.surgery)}><button className={btn} data-testid="toggle-surgery">{t.toggleSurgery}</button></form>
              <form action={roomActiveAction.bind(null, lang, r.id, !r.active)}><button className={btn} data-testid="toggle-room">{r.active ? t.hide : t.show}</button></form>
            </div>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-2xl">{t.addRoom}</h2>
      <form action={createRoomAction.bind(null, lang)} className="card mt-3 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="new-room">{t.name}</label><input id="new-room" name="name" className="field" required minLength={2} maxLength={40} /></div>
        <label className="check-row"><input type="checkbox" name="surgery" /><span>{t.surgery}</span></label>
        <button className="btn" data-testid="create-room">{t.addRoom}</button>
      </form>
    </div>
  );
}
