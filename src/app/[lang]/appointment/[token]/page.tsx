import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { cancelAction } from "./actions";
import { dur } from "@/lib/format";
import { canCancel } from "@/lib/rules";
import { appointmentByToken } from "@/lib/vet";
import { formatPrice, formatWhen, pick } from "@/lib/site";

export const dynamic = "force-dynamic";
// Private link: never indexed.
export const metadata: Metadata = { title: "Appointment", robots: { index: false, follow: false } };

export default async function AppointmentPage({ params, searchParams }: PageProps<"/[lang]/appointment/[token]">) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const a = await appointmentByToken(token);
  if (!a) notFound();
  const d = await getDictionary(lang);
  const t = d.bm;
  const open = a.status === "CONFIRMED";
  const err = typeof sp.err === "string" ? sp.err : null;
  const cancellable = open && canCancel(a.startsAt, new Date(), a.emergency);
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-4xl md:text-5xl">{t.title}</h1>
      {sp.new && <p className="card mt-4" role="status" data-testid="new-note">{t.newNote}</p>}
      {sp.cancelled && <p className="mt-4 font-bold text-ok" role="status" data-testid="cancelled-note">{t.cancelled}</p>}
      {err && <p className="err mt-4" role="alert" data-testid="appt-error">{(t.err as Record<string, string>)[err] ?? t.err.BAD_STATE}</p>}
      <p className="mt-4 flex flex-wrap gap-2"><span className="chip" data-testid="appt-status" data-status={a.status}>{t.status[a.status]}</span>{a.emergency && <span className="chip" data-testid="appt-emergency">{t.emergency}</span>}</p>
      <dl className="card mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="text-muted">{t.when}</dt><dd data-testid="appt-when">{formatWhen(a.startsAt, lang)}</dd>
        <dt className="text-muted">{t.pet}</dt><dd data-testid="appt-pet">{a.pet.name} · {d.species[a.pet.species]}</dd>
        <dt className="text-muted">{t.visit}</dt><dd data-testid="appt-visit">{pick(a.type, "name", lang)}</dd>
        <dt className="text-muted">{t.vet}</dt><dd>{a.vet.name} · {a.room.name}</dd>
        <dt className="text-muted">{t.duration}</dt><dd data-testid="appt-duration">{dur(a.minutes, d.fmt)}</dd>
        <dt className="text-muted">{t.total}</dt><dd data-testid="appt-total">{formatPrice(a.cents, lang)}</dd>
        {a.reason && <><dt className="text-muted">{t.reason}</dt><dd>{a.reason}</dd></>}
      </dl>
      {open && (cancellable ? (
        <form action={cancelAction.bind(null, lang, token)} className="mt-6"><button className="btn btn-ghost" data-testid="cancel-appt">{t.cancel}</button></form>
      ) : <p className="mt-6 text-muted" data-testid="too-late">{a.emergency ? t.lateEmergency : t.late}</p>)}
    </div>
  );
}
