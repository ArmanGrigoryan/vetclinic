// The clinic's service layer: free times for a visit (a vet who treats the species AND a room must both be free, with a cleaning buffer after each
// patient), the emergency reserve, appointments that can never double-book a vet or a room, vaccination records on the pet, private cancel links
// and the admin changes.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { addDays, brusselsToUtc, dayString, formatMinute, isSpam, parseDay, slugify, todayIn, validEmail, validName, validPhone, weekdayOf } from "@/lib/common";
import { AppError, inTx, isUnique, lock, log, text, type Tx } from "@/lib/svc";
import {
  BUFFER_MIN, MAX_OPEN, SPECIES, canCancel, candidateStarts, freeStarts, inWindow, isHoliday, pickPair, reserveOk, roomFree, validDayRule, validSpecies, vaccinationGapOk, vaccinationState,
  type Busy, type DayRule, type Species,
} from "@/lib/rules";

export const types = (all = false) => db.visitType.findMany({ where: all ? {} : { active: true }, orderBy: { position: "asc" } });
export const vets = (all = false) => db.vet.findMany({ where: all ? {} : { active: true }, orderBy: { name: "asc" }, include: { species: true, days: true } });
export const rooms = (all = false) => db.room.findMany({ where: all ? {} : { active: true }, orderBy: { name: "asc" } });

const dayBounds = (day: Date) => ({ from: brusselsToUtc(`${dayString(day)}T00:00`)!, to: brusselsToUtc(`${dayString(addDays(day, 1))}T00:00`)! });
const active = ["CONFIRMED", "COMPLETED"] as const;

export type Visit = { typeId: string; species: string };
async function typeOf(tx: Tx | typeof db, v: Visit) {
  if (!validSpecies(v.species)) throw new AppError("INVALID");
  const t = await tx.visitType.findFirst({ where: { id: v.typeId, active: true } });
  if (!t) throw new AppError("NOT_FOUND");
  return { t, species: v.species as Species };
}

type Slot = { minute: number; vetId: string; roomId: string };
/**
 * Start minutes (with the vet and room that would be used) for a visit on a Brussels day. Regular visits need an hour of notice and cannot use the
 * emergency reserve of a vet's day; an emergency visit is only possible today, needs no notice and may use the reserve. Pass `tx` to read inside a transaction.
 */
export async function availability(o: Visit & { day: string; now?: Date; vetIds?: string[]; roomIds?: string[] }, tx: Tx | typeof db = db): Promise<Slot[]> {
  const now = o.now ?? new Date();
  const day = parseDay(o.day);
  const { t, species } = await typeOf(tx, o);
  if (!day) throw new AppError("INVALID");
  const today = todayIn(now);
  if (!inWindow(day, today) || isHoliday(day)) return [];
  if (t.emergency && day.getTime() !== today.getTime()) return [];
  const { from, to } = dayBounds(day);
  const busyWhere = { status: { in: [...active] }, startsAt: { lt: to }, blockedUntil: { gt: from } };
  const [vl, rl] = await Promise.all([
    tx.vet.findMany({
      where: { active: true, species: { some: { species } }, ...(o.vetIds ? { id: { in: o.vetIds } } : {}) }, orderBy: { name: "asc" },
      include: { days: { where: { weekday: weekdayOf(day) } }, timeOff: { where: { startsAt: { lt: to }, endsAt: { gt: from } } }, appointments: { where: busyWhere } },
    }),
    tx.room.findMany({ where: { active: true, ...(o.roomIds ? { id: { in: o.roomIds } } : {}) }, orderBy: { name: "asc" }, include: { appointments: { where: busyWhere } } }),
  ]);
  const vStarts = new Map<string, Set<number>>();
  for (const v of vl) {
    const d = v.days[0];
    const rule: DayRule | null = d ? { startMin: d.startMin, endMin: d.endMin, breakStart: d.breakStart, breakEnd: d.breakEnd } : null;
    const busy: Busy[] = [...v.appointments.map((b) => ({ start: b.startsAt.getTime(), end: b.blockedUntil.getTime() })), ...v.timeOff.map((x) => ({ start: x.startsAt.getTime(), end: x.endsAt.getTime() }))];
    const regular = v.appointments.filter((b) => !b.emergency).reduce((s, b) => s + b.minutes, 0);
    const room = t.emergency || !rule || reserveOk(rule, regular, t.minutes);
    vStarts.set(v.id, new Set(room ? freeStarts({ day, rule, minutes: t.minutes, busy, now, lead: t.emergency ? 0 : undefined }) : []));
  }
  const all = candidateStarts({ startMin: 0, endMin: 1440, breakStart: null, breakEnd: null }, t.minutes);
  const rStarts = new Map(rl.map((r) => [r.id, new Set(roomFree(all, day, t.minutes, r.appointments.map((b) => ({ start: b.startsAt.getTime(), end: b.blockedUntil.getTime() }))))]));
  const out: Slot[] = [];
  for (const m of [...new Set([...vStarts.values()].flatMap((s) => [...s]))].sort((a, b) => a - b)) {
    const pair = pickPair(
      { vets: vl.filter((v) => vStarts.get(v.id)!.has(m)).map((v) => ({ id: v.id, name: v.name, load: v.appointments.length })), rooms: rl.filter((r) => rStarts.get(r.id)!.has(m)).map((r) => ({ id: r.id, name: r.name, surgery: r.surgery })) },
      t.needsSurgery,
    );
    if (pair) out.push({ minute: m, ...pair });
  }
  return out;
}

const input = z.object({
  typeId: z.string().min(1), species: z.string(), petName: z.string().trim().min(1).max(40), reason: z.string().trim().max(200).optional(),
  day: z.string(), startMin: z.coerce.number().int(), name: z.string().trim(), email: z.string().trim(), phone: z.string().trim().optional(), website: z.string().optional(),
  vetIds: z.array(z.string()).optional(), roomIds: z.array(z.string()).optional(),
});
const isOverlap = (e: unknown) => JSON.stringify(e).includes("23P01") || String(e).includes("no_overlap");

/**
 * Books a visit. The server prices it from the visit type, finds a vet for the species AND a suitable room that are both free, re-checks inside a
 * per-day lock; the two database exclusion constraints are the last guard. A vaccination is refused when the pet had one (or has one booked) within 30 days.
 */
export async function createAppointment(raw: unknown, now = new Date()) {
  const p = input.safeParse(raw);
  if (!p.success) throw new AppError("INVALID");
  const i = p.data;
  if (isSpam(i.website)) throw new AppError("SPAM");
  if (!validName(i.name) || !validEmail(i.email) || !validPhone(i.phone ?? "")) throw new AppError("INVALID");
  const day = parseDay(i.day);
  const start = day ? brusselsToUtc(`${i.day}T${formatMinute(i.startMin)}`) : null;
  if (!day || !start || i.startMin < 0 || i.startMin >= 1440) throw new AppError("INVALID");
  if (!inWindow(day, todayIn(now))) throw new AppError("OUT_OF_WINDOW");
  if (isHoliday(day)) throw new AppError("CLOSED");
  const email = i.email.toLowerCase();
  const known = await db.customer.findUnique({ where: { email }, include: { appointments: { select: { status: true, startsAt: true } } } });
  if (known && known.appointments.filter((b) => b.status === "CONFIRMED" && b.startsAt > now).length >= MAX_OPEN) throw new AppError("TOO_MANY");
  try {
    return await inTx(async (tx) => {
      await lock(tx, `day:${i.day}`);
      const { t, species } = await typeOf(tx, i);
      if (t.emergency && day.getTime() !== todayIn(now).getTime()) throw new AppError("EMERGENCY_TODAY");
      const customer = await tx.customer.upsert({ where: { email }, update: { name: i.name, phone: i.phone || null }, create: { email, name: i.name, phone: i.phone || null } });
      const pet = await tx.pet.findUnique({ where: { customerId_name: { customerId: customer.id, name: i.petName } } });
      if (pet && pet.species !== species) throw new AppError("INVALID");
      if (t.isVaccination && pet) {
        if (!vaccinationGapOk(pet.lastVaccinatedAt ? todayIn(pet.lastVaccinatedAt) : null, day)) throw new AppError("VACC_TOO_SOON");
        const near = await tx.appointment.count({ where: { petId: pet.id, status: { in: [...active] }, type: { isVaccination: true }, startsAt: { gte: dayBounds(addDays(day, -29)).from, lt: dayBounds(addDays(day, 30)).from } } });
        if (near > 0) throw new AppError("VACC_TOO_SOON");
      }
      const slot = (await availability({ ...i, now }, tx)).find((x) => x.minute === i.startMin);
      if (!slot) throw new AppError("SLOT_TAKEN");
      const petId = pet?.id ?? (await tx.pet.create({ data: { customerId: customer.id, name: i.petName, species } })).id;
      const end = new Date(start.getTime() + t.minutes * 60_000);
      const a = await tx.appointment.create({
        data: {
          token: randomBytes(18).toString("base64url"), vetId: slot.vetId, roomId: slot.roomId, customerId: customer.id, petId, typeId: t.id, emergency: t.emergency, reason: i.reason || null,
          startsAt: start, endsAt: end, blockedUntil: new Date(end.getTime() + BUFFER_MIN * 60_000), minutes: t.minutes, cents: t.cents,
        },
      });
      await log(tx, "customer", "appointment.created", "Appointment", a.id, `${t.slug} ${species} ${i.day} ${i.startMin}`);
      return a;
    });
  } catch (e) {
    if (isOverlap(e)) throw new AppError("SLOT_TAKEN");
    throw e;
  }
}

export const appointmentByToken = (token: string) => db.appointment.findUnique({ where: { token }, include: { vet: true, room: true, customer: true, type: true, pet: true } });

/** Cancelling through the private link needs 12 hours of notice; emergencies cannot be cancelled online. */
export async function cancelByToken(token: string, now = new Date()) {
  const a = await db.appointment.findUnique({ where: { token } });
  if (!a) throw new AppError("NOT_FOUND");
  if (a.status !== "CONFIRMED") throw new AppError("BAD_STATE");
  if (!canCancel(a.startsAt, now, a.emergency)) throw new AppError("LATE");
  const r = await db.appointment.updateMany({ where: { id: a.id, status: "CONFIRMED" }, data: { status: "CANCELLED", cancelledAt: now } });
  if (r.count === 0) throw new AppError("BAD_STATE");
  await log(db, "customer", "appointment.cancelled", "Appointment", a.id);
}
/**
 * Staff close an appointment: completed or no-show only after the start; cancelling any time before. One change wins. Completing a vaccination
 * records the date on the pet inside the same transaction (and never moves it back).
 */
export async function setStatus(id: string, to: "COMPLETED" | "NO_SHOW" | "CANCELLED", actor: string, now = new Date()) {
  const a = await db.appointment.findUnique({ where: { id }, include: { type: true } });
  if (!a) throw new AppError("NOT_FOUND");
  if (a.status !== "CONFIRMED") throw new AppError("BAD_STATE");
  if (to !== "CANCELLED" && a.startsAt > now) throw new AppError("TOO_EARLY");
  await inTx(async (tx) => {
    const r = await tx.appointment.updateMany({ where: { id, status: "CONFIRMED" }, data: { status: to, ...(to === "CANCELLED" ? { cancelledAt: now } : {}) } });
    if (r.count === 0) throw new AppError("BAD_STATE");
    if (to === "COMPLETED" && a.type.isVaccination) await tx.pet.updateMany({ where: { id: a.petId, OR: [{ lastVaccinatedAt: null }, { lastVaccinatedAt: { lt: a.startsAt } }] }, data: { lastVaccinatedAt: a.startsAt } });
    await log(tx, actor, `appointment.${to.toLowerCase()}`, "Appointment", id);
  });
}

// ---- Admin ----
const typeInput = z.object({ nameEn: text(2, 60), nameNl: text(2, 60), nameFr: text(2, 60), minutes: z.coerce.number().int().min(10).max(180), cents: z.coerce.number().int().min(0).max(100_000), needsSurgery: z.boolean().default(false), isVaccination: z.boolean().default(false), emergency: z.boolean().default(false) });
export async function saveType(id: string | null, raw: unknown, actor: string) {
  const p = typeInput.safeParse(raw);
  if (!p.success || p.data.minutes % 5 !== 0 || (p.data.emergency && p.data.isVaccination)) throw new AppError("INVALID");
  if (id) {
    if (!(await db.visitType.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND");
    await db.visitType.update({ where: { id }, data: p.data });
    await log(db, actor, "type.updated", "VisitType", id);
    return;
  }
  const base = slugify(p.data.nameEn) || "visit";
  for (let n = 0; n < 5; n++) {
    try {
      const x = await db.visitType.create({ data: { ...p.data, slug: n === 0 ? base : `${base}-${n + 1}`, position: (await db.visitType.count()) * 10 } });
      await log(db, actor, "type.created", "VisitType", x.id);
      return;
    } catch (e) {
      if (!isUnique(e)) throw e;
    }
  }
  throw new AppError("INVALID");
}
export async function setTypeActive(id: string, on: boolean, actor: string) {
  const r = await db.visitType.updateMany({ where: { id }, data: { active: on } });
  if (r.count === 0) throw new AppError("NOT_FOUND");
  await log(db, actor, on ? "type.shown" : "type.hidden", "VisitType", id);
}

const upcoming = (where: Record<string, unknown>, now: Date) => db.appointment.count({ where: { ...where, status: "CONFIRMED", startsAt: { gte: now } } });

export async function createVet(name: string, species: string[], actor: string) {
  const n = name.trim();
  if (!validName(n) || species.length === 0 || !species.every(validSpecies) || new Set(species).size !== species.length) throw new AppError("INVALID");
  const base = slugify(n) || "vet";
  for (let k = 0; k < 5; k++) {
    try {
      const v = await db.vet.create({ data: { name: n, slug: k === 0 ? base : `${base}-${k + 1}`, species: { create: species.map((s) => ({ species: s as Species })) } } });
      await log(db, actor, "vet.created", "Vet", v.id);
      return v;
    } catch (e) {
      if (!isUnique(e)) throw e;
    }
  }
  throw new AppError("INVALID");
}
/** A vet with upcoming appointments cannot be hidden, and cannot lose a species while one of that species is booked with them. */
export async function setVetActive(id: string, on: boolean, actor: string, now = new Date()) {
  if (!(await db.vet.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND");
  if (!on && (await upcoming({ vetId: id }, now)) > 0) throw new AppError("HAS_BOOKINGS");
  await db.vet.update({ where: { id }, data: { active: on } });
  await log(db, actor, on ? "vet.shown" : "vet.hidden", "Vet", id);
}
export async function setVetSpecies(id: string, species: string[], actor: string, now = new Date()) {
  if (species.length === 0 || !species.every(validSpecies) || new Set(species).size !== species.length) throw new AppError("INVALID");
  if (!(await db.vet.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND");
  for (const sp of SPECIES.filter((s) => !species.includes(s))) {
    if ((await upcoming({ vetId: id, pet: { species: sp } }, now)) > 0) throw new AppError("HAS_BOOKINGS");
  }
  await inTx(async (tx) => {
    await tx.vetSpecies.deleteMany({ where: { vetId: id, species: { notIn: species as Species[] } } });
    await tx.vetSpecies.createMany({ data: species.map((s) => ({ vetId: id, species: s as Species })), skipDuplicates: true });
    await log(tx, actor, "vet.species", "Vet", id);
  });
}
export async function createRoom(name: string, surgery: boolean, actor: string) {
  const n = name.trim();
  if (n.length < 2 || n.length > 40) throw new AppError("INVALID");
  const base = slugify(n) || "room";
  for (let k = 0; k < 5; k++) {
    try {
      const r = await db.room.create({ data: { name: n, surgery, slug: k === 0 ? base : `${base}-${k + 1}` } });
      await log(db, actor, "room.created", "Room", r.id);
      return r;
    } catch (e) {
      if (!isUnique(e)) throw e;
    }
  }
  throw new AppError("INVALID");
}
/** A room with upcoming patients cannot be hidden, and the surgery room cannot become an ordinary room while a surgery visit is booked in it. */
export async function updateRoom(id: string, o: { active?: boolean; surgery?: boolean }, actor: string, now = new Date()) {
  if (!(await db.room.findUnique({ where: { id } }))) throw new AppError("NOT_FOUND");
  if (o.active === false && (await upcoming({ roomId: id }, now)) > 0) throw new AppError("HAS_BOOKINGS");
  if (o.surgery === false && (await upcoming({ roomId: id, type: { needsSurgery: true } }, now)) > 0) throw new AppError("HAS_BOOKINGS");
  await db.room.update({ where: { id }, data: { ...(o.active !== undefined ? { active: o.active } : {}), ...(o.surgery !== undefined ? { surgery: o.surgery } : {}) } });
  await log(db, actor, "room.updated", "Room", id);
}
function brusselsLocal(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute };
}
/** Sets or clears (null) a vet's working day. Shortening a day over confirmed appointments is refused. */
export async function saveWorkDay(vetId: string, weekday: number, rule: DayRule | null, actor: string, now = new Date()) {
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw new AppError("INVALID");
  if (!(await db.vet.findUnique({ where: { id: vetId } }))) throw new AppError("NOT_FOUND");
  if (rule && !validDayRule(rule)) throw new AppError("INVALID");
  const future = await db.appointment.findMany({ where: { vetId, status: "CONFIRMED", startsAt: { gte: now } }, select: { startsAt: true, endsAt: true } });
  for (const b of future) {
    const ds = brusselsLocal(b.startsAt);
    if (weekdayOf(parseDay(ds.day)!) !== weekday) continue;
    const endMin = ds.minute + Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
    const fits = rule && ds.minute >= rule.startMin && endMin <= rule.endMin && !(rule.breakStart != null && rule.breakEnd != null && ds.minute < rule.breakEnd && rule.breakStart < endMin);
    if (!fits) throw new AppError("HAS_BOOKINGS");
  }
  if (!rule) await db.workDay.deleteMany({ where: { vetId, weekday } });
  else await db.workDay.upsert({ where: { vetId_weekday: { vetId, weekday } }, update: rule, create: { vetId, weekday, ...rule } });
  await log(db, actor, "workday.saved", "Vet", vetId, `${weekday}`);
}
export async function addTimeOff(vetId: string, from: string, to: string, reason: string, actor: string) {
  const a = brusselsToUtc(from), b = brusselsToUtc(to);
  if (!a || !b || b <= a || reason.length > 80) throw new AppError("INVALID");
  if (!(await db.vet.findUnique({ where: { id: vetId } }))) throw new AppError("NOT_FOUND");
  return inTx(async (tx) => {
    await lock(tx, `vet:${vetId}`);
    if ((await tx.appointment.count({ where: { vetId, status: "CONFIRMED", startsAt: { lt: b }, endsAt: { gt: a } } })) > 0) throw new AppError("HAS_BOOKINGS");
    const t = await tx.timeOff.create({ data: { vetId, startsAt: a, endsAt: b, reason: reason.trim() || null } });
    await log(tx, actor, "timeoff.added", "Vet", vetId);
    return t;
  });
}
export async function removeTimeOff(id: string, actor: string) {
  const t = await db.timeOff.findUnique({ where: { id } });
  if (!t) throw new AppError("NOT_FOUND");
  await db.timeOff.delete({ where: { id } });
  await log(db, actor, "timeoff.removed", "Vet", t.vetId);
}

export async function stats(now = new Date()) {
  const { from, to } = dayBounds(todayIn(now));
  const monthStart = brusselsToUtc(`${dayString(todayIn(now)).slice(0, 8)}01T00:00`)!;
  const [today, upcomingN, emergencies, month] = await Promise.all([
    db.appointment.count({ where: { status: { in: [...active] }, startsAt: { gte: from, lt: to } } }),
    db.appointment.count({ where: { status: "CONFIRMED", startsAt: { gte: now } } }),
    db.appointment.count({ where: { emergency: true, status: { in: [...active] }, startsAt: { gte: from, lt: to } } }),
    db.appointment.aggregate({ where: { status: "COMPLETED", startsAt: { gte: monthStart } }, _sum: { cents: true } }),
  ]);
  return { today, upcoming: upcomingN, emergencies, monthCents: month._sum.cents ?? 0 };
}

/** Pets with their vaccination state, the ones that need attention first (for the recall list). */
export async function recallList(now = new Date()) {
  const today = todayIn(now);
  const pets = await db.pet.findMany({ include: { customer: { select: { name: true, email: true } } }, orderBy: { name: "asc" } });
  const rank = { OVERDUE: 0, NONE: 1, DUE_SOON: 2, VALID: 3 } as const;
  return pets.map((p) => ({ ...p, state: vaccinationState(p.lastVaccinatedAt ? todayIn(p.lastVaccinatedAt) : null, today) })).sort((a, b) => rank[a.state] - rank[b.state] || a.name.localeCompare(b.name));
}
