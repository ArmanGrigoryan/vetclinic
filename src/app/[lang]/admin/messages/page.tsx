import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { toggleMessageAction } from "./actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function MessagesAdmin({ params, searchParams }: PageProps<"/[lang]/admin/messages">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER", "STAFF"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.ms;
  const rows = await db.message.findMany({ orderBy: [{ handled: "asc" }, { createdAt: "desc" }], take: 60 });
  const when = (x: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Brussels" }).format(x);
  return (
    <div>
      <h1 className="text-4xl">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.done} />
      {rows.length === 0 ? <p className="mt-6 text-muted">{d.admin.empty}</p> : (
        <ul className="mt-4 grid gap-3" data-testid="messages">
          {rows.map((m) => (
            <li key={m.id} className={`card ${m.handled ? "opacity-70" : ""}`} data-testid="message-row" data-handled={m.handled ? "1" : "0"}>
              <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-bold">#{m.messageNo} · {m.topic}</p><time className="text-sm text-muted" dateTime={m.createdAt.toISOString()}>{when(m.createdAt)}</time></div>
              <p className="text-sm">{m.name} · <a className="underline" href={`mailto:${m.email}`}>{m.email}</a></p>
              <p className="mt-2 whitespace-pre-wrap">{m.body}</p>
              <form action={toggleMessageAction.bind(null, lang, m.id, !m.handled)} className="mt-3"><button className="btn btn-ghost !min-h-[40px]" data-testid="toggle-message">{m.handled ? t.reopen : t.markHandled}</button></form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
