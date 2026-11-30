import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { statusAction } from "../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Flash } from "@/components/Flash";
import { addDays, brusselsToUtc, dayString, parseDay, todayIn } from "@/lib/common";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { formatPrice, formatTime, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Appointments({ params, searchParams }: PageProps<"/[lang]/admin/appointments">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER", "STAFF"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.ap;
  const now = new Date();
  const day = parseDay(typeof sp.day === "string" ? sp.day : "") ?? todayIn(now);
  const ds = dayString(day);
  const rows = await db.appointment.findMany({
    where: { startsAt: { gte: brusselsToUtc(`${ds}T00:00`)!, lt: brusselsToUtc(`${dayString(addDays(day, 1))}T00:00`)! } },
    orderBy: { startsAt: "asc" },
    include: { vet: { select: { name: true } }, room: { select: { name: true } }, customer: { select: { name: true, email: true } }, pet: true, type: true },
  });
  const btn = "btn btn-ghost !min-h-[34px] !px-3";
  return (
    <div>
      <AutoRefresh seconds={20} />
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="day">{t.day}</label><input id="day" name="day" type="date" className="field" defaultValue={ds} data-testid="admin-day" /></div>
        <button className="btn" data-testid="admin-show">{t.show}</button>
      </form>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.done} />
      {rows.length === 0 ? <p className="mt-6 text-muted" data-testid="none">{t.none}</p> : (
        <ul className="mt-6 grid gap-3" data-testid="appointments">
          {rows.map((a) => (
            <li key={a.id} className="card flex flex-wrap items-center justify-between gap-3 !py-3" data-testid="appt-row" data-status={a.status} data-customer={a.customer.email} data-emergency={a.emergency ? "1" : "0"}>
              <div>
                <p><strong>{formatTime(a.startsAt, lang)}</strong> · {a.pet.name} ({d.species[a.pet.species]}) · {pick(a.type, "name", lang)}{a.emergency ? " ⚠" : ""}</p>
                <p className="byline">{t.with.replace("{vet}", a.vet.name).replace("{room}", a.room.name)} · {a.customer.name} · {a.customer.email} · {formatPrice(a.cents, lang)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip">{d.bm.status[a.status]}</span>
                {a.status === "CONFIRMED" && a.startsAt <= now && <form action={statusAction.bind(null, lang, a.id, "COMPLETED", ds)}><button className={btn} data-testid="complete">{t.complete}</button></form>}
                {a.status === "CONFIRMED" && a.startsAt <= now && <form action={statusAction.bind(null, lang, a.id, "NO_SHOW", ds)}><button className={btn} data-testid="noshow">{t.noShow}</button></form>}
                {a.status === "CONFIRMED" && <form action={statusAction.bind(null, lang, a.id, "CANCELLED", ds)}><button className={btn} data-testid="cancel">{t.cancel}</button></form>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
