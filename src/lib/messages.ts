import { z } from "zod";
import { db } from "@/lib/db";
import { isSpam, validEmail, validMessageBody, validName, validTopic } from "@/lib/common";
import { AppError, log } from "@/lib/svc";

export const messageInput = z.object({ name: z.string().trim(), email: z.string().trim(), topic: z.string().trim(), body: z.string().trim(), locale: z.enum(["en", "nl", "fr"]).default("en"), website: z.string().optional() });

/** A contact-form message: validated, spam-checked (honeypot) and limited to 5 per email per day. */
export async function createMessage(raw: unknown, now = new Date()) {
  const p = messageInput.safeParse(raw);
  if (!p.success) throw new AppError("INVALID");
  const i = p.data;
  if (isSpam(i.website)) throw new AppError("SPAM");
  if (!validName(i.name) || !validEmail(i.email) || !validTopic(i.topic) || !validMessageBody(i.body)) throw new AppError("INVALID");
  if ((await db.message.count({ where: { email: i.email.toLowerCase(), createdAt: { gte: new Date(now.getTime() - 86_400_000) } } })) >= 5) throw new AppError("TOO_MANY");
  const m = await db.message.create({ data: { name: i.name, email: i.email.toLowerCase(), topic: i.topic, body: i.body, locale: i.locale, createdAt: now } });
  await log(db, "visitor", "message.created", "Message", m.id, `#${m.messageNo}`);
  return m;
}

export async function setMessageHandled(id: string, handled: boolean, actor: string) {
  if (!(await db.message.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND");
  await db.$transaction([db.message.update({ where: { id }, data: { handled } }), db.activityLog.create({ data: { actor, action: handled ? "message.handled" : "message.reopened", entity: "Message", entityId: id } })]);
}
