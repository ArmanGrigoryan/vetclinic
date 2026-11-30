import { afterAll, describe, expect, it } from "vitest";
import { brusselsToUtc } from "./common";
import { db } from "./db";
import { addTimeOff, availability, cancelByToken, createAppointment, createVet, saveType, saveWorkDay, setStatus, setVetActive, setVetSpecies, stats, updateRoom } from "./vet";
import { codeOf } from "./svc";

const stamp = Date.now().toString(36);
let n = 0;
const mail = () => `c${++n}-${stamp}@it.example`;
const now = new Date("2040-03-15T10:00:00Z"); // a Thursday, 11:00 in Brussels
const TUE = "2040-03-20";
const HOUR = 3_600_000;

type Flags = { needsSurgery?: boolean; isVaccination?: boolean; emergency?: boolean };
const visitType = (label: string, minutes: number, f: Flags = {}, cents = 4500) =>
  db.visitType.create({ data: { slug: `it-${label.toLowerCase()}-${++n}-${stamp}`, nameEn: `IT ${label}`, nameNl: `IT ${label}`, nameFr: `IT ${label}`, minutes, cents, ...f } });
async function vet(label: string, species: ("DOG" | "CAT" | "RABBIT" | "BIRD" | "EXOTIC")[] = ["DOG"], from = 9 * 60, to = 17 * 60) {
  const v = await db.vet.create({ data: { slug: `it-${label.toLowerCase()}-${++n}-${stamp}`, name: `IT ${label} ${stamp}`, species: { create: species.map((s) => ({ species: s })) } } });
  await db.workDay.createMany({ data: [1, 2, 3, 4, 5, 6].map((weekday) => ({ vetId: v.id, weekday, startMin: from, endMin: to, breakStart: 12 * 60, breakEnd: 13 * 60 })) });
  return v;
}
const room = (label: string, surgery = false) => db.room.create({ data: { slug: `it-${label.toLowerCase()}-${++n}-${stamp}`, name: `IT ${label} ${stamp}`, surgery } });
type Own = { vetIds: string[]; roomIds: string[] };
const visit = (typeId: string, own: Own, over: Record<string, unknown> = {}) => ({ typeId, species: "DOG", petName: "Rex", day: TUE, startMin: 10 * 60, name: "IT Owner", email: mail(), ...own, ...over });
const book = (typeId: string, own: Own, over: Record<string, unknown> = {}, at = now) => createAppointment(visit(typeId, own, over), at);
const avail = (typeId: string, own: Own, over: Record<string, unknown> = {}) => availability({ typeId, species: "DOG", day: TUE, now, ...own, ...over });
/** An appointment written straight into the database (for the past, very close times or to fill a day). */
async function raw(vetId: string, roomId: string, typeId: string, email: string, startsAt: Date, minutes = 30, o: { emergency?: boolean; petName?: string; species?: "DOG" | "CAT" } = {}) {
  const c = await db.customer.upsert({ where: { email }, update: {}, create: { email, name: "IT Owner" } });
  const petName = o.petName ?? "Rex";
  const pet = await db.pet.upsert({ where: { customerId_name: { customerId: c.id, name: petName } }, update: {}, create: { customerId: c.id, name: petName, species: o.species ?? "DOG" } });
  const end = new Date(startsAt.getTime() + minutes * 60_000);
  return db.appointment.create({ data: { token: `it-${++n}-${stamp}`, vetId, roomId, customerId: c.id, petId: pet.id, typeId, emergency: o.emergency ?? false, startsAt, endsAt: end, blockedUntil: new Date(end.getTime() + 10 * 60_000), minutes, cents: 4500 } });
}
const at = (day: string, hhmm: string) => brusselsToUtc(`${day}T${hhmm}`)!;

afterAll(async () => {
  await db.appointment.deleteMany({ where: { customer: { email: { endsWith: "@it.example" } } } });
  await db.customer.deleteMany({ where: { email: { endsWith: "@it.example" } } });
  await db.vet.deleteMany({ where: { name: { startsWith: "IT " } } });
  await db.room.deleteMany({ where: { name: { startsWith: "IT " } } });
  await db.visitType.deleteMany({ where: { slug: { startsWith: "it-" } } });
  await db.activityLog.deleteMany({ where: { actor: "it-admin" } });
});

describe("availability: a vet for the species AND a room", () => {
  it("needs a vet who treats the species and a free room; closed days and the window give nothing", async () => {
    const consult = await visitType("Consult", 45);
    const v = await vet("Anna", ["DOG"]);
    const r = await room("Room");
    const own = { vetIds: [v.id], roomIds: [r.id] };
    const slots = await avail(consult.id, own);
    expect(slots[0].minute).toBe(9 * 60);
    expect(slots.map((x) => x.minute)).toContain(11 * 60 + 15); // 45 minutes ends exactly at the break
    expect(slots.map((x) => x.minute)).not.toContain(11 * 60 + 30);
    expect(await avail(consult.id, own, { species: "CAT" })).toEqual([]); // she does not treat cats
    expect((await avail(consult.id, { vetIds: [v.id], roomIds: [] })).length).toBe(0); // no room
    expect((await avail(consult.id, { vetIds: [], roomIds: [r.id] })).length).toBe(0); // no vet
    expect(await avail(consult.id, own, { day: "2040-04-02" })).toEqual([]); // Easter Monday
    expect(await avail(consult.id, own, { day: "2040-04-20" })).toEqual([]); // beyond 30 days
    expect(await codeOf(avail(consult.id, own, { species: "DRAGON" }))).toBe("INVALID");
    expect(await codeOf(avail("nope", own))).toBe("NOT_FOUND");
  });

  it("dental care needs the surgery room; an ordinary visit prefers an ordinary room", async () => {
    const dental = await visitType("Dental", 45, { needsSurgery: true });
    const consult = await visitType("Plain", 20);
    const v = await vet("Bert");
    const plain = await room("Plain"), surgery = await room("Surgery", true);
    expect((await avail(dental.id, { vetIds: [v.id], roomIds: [plain.id] })).length).toBe(0);
    expect((await avail(dental.id, { vetIds: [v.id], roomIds: [plain.id, surgery.id] }))[0].roomId).toBe(surgery.id);
    expect((await avail(consult.id, { vetIds: [v.id], roomIds: [plain.id, surgery.id] }))[0].roomId).toBe(plain.id);
    expect((await avail(consult.id, { vetIds: [v.id], roomIds: [surgery.id] }))[0].roomId).toBe(surgery.id); // only when nothing else is free
  });
});

describe("booking", () => {
  it("fixes time and price, blocks vet and room until the cleaning is done, and reuses the pet record", async () => {
    const consult = await visitType("Fix", 30, {}, 5000);
    const v = await vet("Cleo");
    const own = { vetIds: [v.id], roomIds: [(await room("Fix")).id] };
    const email = mail();
    const a = await book(consult.id, own, { email, startMin: 10 * 60 });
    expect([a.minutes, a.cents]).toEqual([30, 5000]);
    expect(a.blockedUntil.getTime() - a.endsAt.getTime()).toBe(10 * 60_000);
    expect(await codeOf(book(consult.id, own, { startMin: 10 * 60 + 30 }))).toBe("SLOT_TAKEN"); // the room is still being cleaned
    const next = await book(consult.id, own, { email, startMin: 10 * 60 + 45 }); // 10:30 end + 10 minutes of cleaning = 10:40; the grid gives 10:45
    expect(next.petId).toBe(a.petId); // same owner, same animal name: one record
    expect(await codeOf(book(consult.id, own, { email, species: "CAT", petName: "Rex", startMin: 14 * 60 }))).toBe("INVALID"); // Rex is a dog on file
    await db.visitType.update({ where: { id: consult.id }, data: { cents: 99_000 } });
    expect((await db.appointment.findUniqueOrThrow({ where: { id: a.id } })).cents).toBe(5000); // history keeps its price
  });

  it("one room for two vets, or one vet with two rooms: only one patient at a time", async () => {
    const consult = await visitType("Duo", 30);
    const v1 = await vet("Dora"), v2 = await vet("Emil");
    const r1 = await room("OnlyRoom");
    await book(consult.id, { vetIds: [v1.id, v2.id], roomIds: [r1.id] }, { startMin: 10 * 60 });
    expect(await codeOf(book(consult.id, { vetIds: [v1.id, v2.id], roomIds: [r1.id] }, { startMin: 10 * 60 }))).toBe("SLOT_TAKEN");
    const v3 = await vet("Finn");
    const r2 = await room("RoomA"), r3 = await room("RoomB");
    await book(consult.id, { vetIds: [v3.id], roomIds: [r2.id, r3.id] }, { startMin: 10 * 60 });
    expect(await codeOf(book(consult.id, { vetIds: [v3.id], roomIds: [r2.id, r3.id] }, { startMin: 10 * 60 }))).toBe("SLOT_TAKEN");
    const both = { vetIds: [v1.id, v2.id, v3.id], roomIds: [r2.id, r3.id] };
    const x = await book(consult.id, both, { startMin: 14 * 60 });
    const y = await book(consult.id, both, { startMin: 14 * 60 });
    expect(x.vetId).not.toBe(y.vetId);
    expect(x.roomId).not.toBe(y.roomId);
  });

  it("6 owners racing for the only vet and room: exactly one wins", async () => {
    const consult = await visitType("Race", 30);
    const own = { vetIds: [(await vet("Gus")).id], roomIds: [(await room("RaceRoom")).id] };
    const r = await Promise.all(Array.from({ length: 6 }, () => book(consult.id, own, { startMin: 15 * 60 }).then(() => "ok", (e) => e.code)));
    expect(r.filter((x) => x === "ok")).toHaveLength(1);
    expect(r.filter((x) => x === "SLOT_TAKEN")).toHaveLength(5);
  });

  it("refuses spam, bad input, holidays, the past window and a fourth open appointment", async () => {
    const consult = await visitType("Rules", 20);
    const own = { vetIds: [(await vet("Hana")).id], roomIds: [(await room("RulesRoom")).id] };
    expect(await codeOf(book(consult.id, own, { website: "http://x.example" }))).toBe("SPAM");
    expect(await codeOf(book(consult.id, own, { email: "nope" }))).toBe("INVALID");
    expect(await codeOf(book(consult.id, own, { petName: "x".repeat(41) }))).toBe("INVALID");
    expect(await codeOf(book(consult.id, own, { reason: "x".repeat(201) }))).toBe("INVALID");
    expect(await codeOf(book(consult.id, own, { species: "DRAGON" }))).toBe("INVALID");
    expect(await codeOf(book(consult.id, own, { day: "2040-02-30" }))).toBe("INVALID");
    expect(await codeOf(book(consult.id, own, { day: "2040-04-02" }))).toBe("CLOSED");
    expect(await codeOf(book(consult.id, own, { day: "2040-04-20" }))).toBe("OUT_OF_WINDOW");
    expect(await codeOf(book(consult.id, own, { startMin: 3 * 60 }))).toBe("SLOT_TAKEN");
    const email = mail();
    for (const m of [9 * 60, 10 * 60, 14 * 60]) await book(consult.id, own, { email, startMin: m });
    expect(await codeOf(book(consult.id, own, { email, startMin: 15 * 60 }))).toBe("TOO_MANY");
  });
});

describe("emergencies and the daily reserve", () => {
  const now2 = new Date("2040-03-20T07:00:00Z"); // Tuesday 08:00 in Brussels

  it("regular visits cannot use the last hour of a vet's day; an emergency can, and only today", async () => {
    const regular = await visitType("Regular", 20);
    const urgent = await visitType("Urgent", 30, { emergency: true });
    const filler = await visitType("Filler", 60);
    const v = await vet("Ines"); // 9 to 17 with a one-hour break: 420 workable minutes, 360 for regular visits
    const r = await room("ReserveRoom");
    const own = { vetIds: [v.id], roomIds: [r.id] };
    for (const t of ["09:00", "10:10", "11:20", "13:00", "14:10", "15:20"]) await raw(v.id, r.id, filler.id, mail(), at(TUE, t), 60); // 360 regular minutes
    // 16:30 to 17:00 is free and a 20-minute visit would fit, but it would eat into the reserve
    expect(await availability({ typeId: regular.id, species: "DOG", day: TUE, now: now2, ...own })).toEqual([]);
    const em = await availability({ typeId: urgent.id, species: "DOG", day: TUE, now: now2, ...own });
    expect(em.map((x) => x.minute)).toEqual([16 * 60 + 30]);
    const a = await createAppointment(visit(urgent.id, own, { startMin: 16 * 60 + 30 }), now2);
    expect(a.emergency).toBe(true);
    expect(await codeOf(createAppointment(visit(urgent.id, own, { day: "2040-03-21", startMin: 10 * 60 }), now2))).toBe("EMERGENCY_TODAY");
    expect(await availability({ typeId: urgent.id, species: "DOG", day: "2040-03-21", now: now2, ...own })).toEqual([]);
  });

  it("emergencies need no notice and are never cancelled online; regular ones close 12 hours before", async () => {
    const regular = await visitType("Cancel", 20);
    const urgent = await visitType("Urgent2", 30, { emergency: true });
    const v = await vet("Jos");
    const r = await room("CancelRoom");
    const own = { vetIds: [v.id], roomIds: [r.id] };
    const justNow = new Date(at(TUE, "10:00").getTime() - 15 * 60_000); // 15 minutes before
    expect((await availability({ typeId: regular.id, species: "DOG", day: TUE, now: justNow, ...own })).map((x) => x.minute)).not.toContain(10 * 60); // an hour of notice
    expect((await availability({ typeId: urgent.id, species: "DOG", day: TUE, now: justNow, ...own })).map((x) => x.minute)).toContain(10 * 60);
    const e = await raw(v.id, r.id, urgent.id, mail(), new Date(now.getTime() + 48 * HOUR), 30, { emergency: true });
    expect(await codeOf(cancelByToken(e.token, now))).toBe("LATE");
    const exactly = await raw(v.id, r.id, regular.id, mail(), new Date(now.getTime() + 12 * HOUR), 20);
    await cancelByToken(exactly.token, now); // exactly 12 hours is allowed
    const close = await raw(v.id, r.id, regular.id, mail(), new Date(now.getTime() + 12 * HOUR - 60_000), 20);
    expect(await codeOf(cancelByToken(close.token, now))).toBe("LATE");
    expect(await codeOf(cancelByToken(exactly.token, now))).toBe("BAD_STATE"); // already cancelled
    expect(await codeOf(cancelByToken("nope", now))).toBe("NOT_FOUND");
  });
});

describe("vaccination records", () => {
  it("a vaccination needs 30 days after the last one and after any booked one; completing it records the date on the pet", async () => {
    const vacc = await visitType("Vacc", 15, { isVaccination: true });
    const v = await vet("Kira");
    const own = { vetIds: [v.id], roomIds: [(await room("VaccRoom")).id] };
    const email = mail();
    const first = await book(vacc.id, own, { email, petName: "Luna", day: TUE, startMin: 10 * 60 });
    expect(await codeOf(book(vacc.id, own, { email, petName: "Luna", day: "2040-04-10", startMin: 10 * 60 }))).toBe("VACC_TOO_SOON"); // 21 days after the booked one
    await book(vacc.id, own, { email, petName: "Milo", species: "DOG", day: "2040-04-10", startMin: 10 * 60 }); // another animal is fine
    // completing records the date; never moves it back
    const past = await raw(v.id, own.roomIds[0], vacc.id, email, new Date("2040-03-10T09:00:00Z"), 15, { petName: "Luna" });
    await setStatus(past.id, "COMPLETED", "it-admin", now);
    expect((await db.pet.findUniqueOrThrow({ where: { id: first.petId } })).lastVaccinatedAt?.toISOString()).toBe("2040-03-10T09:00:00.000Z");
    const older = await raw(v.id, own.roomIds[0], vacc.id, email, new Date("2040-03-01T09:00:00Z"), 15, { petName: "Luna" });
    await setStatus(older.id, "COMPLETED", "it-admin", now);
    expect((await db.pet.findUniqueOrThrow({ where: { id: first.petId } })).lastVaccinatedAt?.toISOString()).toBe("2040-03-10T09:00:00.000Z");
    await db.appointment.update({ where: { id: first.id }, data: { status: "CANCELLED" } }); // the booked one no longer counts once cancelled
    // 30 calendar days after 10 March is 9 April: 8 April is too soon, 9 April is fine
    expect(await codeOf(createAppointment(visit(vacc.id, own, { email, petName: "Luna", day: "2040-04-08", startMin: 10 * 60 }), new Date("2040-03-20T10:00:00Z")))).toBe("VACC_TOO_SOON");
    await createAppointment(visit(vacc.id, own, { email, petName: "Luna", day: "2040-04-09", startMin: 10 * 60 }), new Date("2040-03-20T10:00:00Z"));
  });

  it("a no-show or an ordinary visit records no vaccination, and two staff clicks cannot both win", async () => {
    const vacc = await visitType("Vacc2", 15, { isVaccination: true });
    const plain = await visitType("Plain2", 15);
    const v = await vet("Lars");
    const r = await room("Vacc2Room");
    const email = mail();
    const ns = await raw(v.id, r.id, vacc.id, email, new Date("2040-03-12T09:00:00Z"), 15, { petName: "Nox" });
    await setStatus(ns.id, "NO_SHOW", "it-admin", now);
    const ord = await raw(v.id, r.id, plain.id, email, new Date("2040-03-12T10:00:00Z"), 15, { petName: "Nox" });
    await setStatus(ord.id, "COMPLETED", "it-admin", now);
    expect((await db.pet.findUniqueOrThrow({ where: { id: ns.petId } })).lastVaccinatedAt).toBeNull();
    const dbl = await raw(v.id, r.id, vacc.id, email, new Date("2040-03-12T11:00:00Z"), 15, { petName: "Nox" });
    const res = await Promise.all([setStatus(dbl.id, "COMPLETED", "it-admin", now), setStatus(dbl.id, "NO_SHOW", "it-admin", now)].map((p) => p.then(() => "ok", (e) => e.code)));
    expect(res.filter((x) => x === "ok")).toHaveLength(1);
    expect(await codeOf(setStatus(dbl.id, "CANCELLED", "it-admin", now))).toBe("BAD_STATE");
    const future = await raw(v.id, r.id, vacc.id, email, new Date(now.getTime() + 5 * HOUR), 15, { petName: "Nox" });
    expect(await codeOf(setStatus(future.id, "COMPLETED", "it-admin", now))).toBe("TOO_EARLY"); // not started yet
    await setStatus(future.id, "CANCELLED", "it-admin", now); // cancelling before the start is fine
  });
});

describe("admin guards", () => {
  it("visit types are validated; a vet or room with upcoming patients keeps its species, hours and visibility", async () => {
    expect(await codeOf(saveType(null, { nameEn: "IT Bad", nameNl: "IT Bad", nameFr: "IT Bad", minutes: 12, cents: 100 }, "it-admin"))).toBe("INVALID"); // not a multiple of 5
    expect(await codeOf(saveType(null, { nameEn: "IT Bad", nameNl: "IT Bad", nameFr: "IT Bad", minutes: 20, cents: 100, emergency: true, isVaccination: true }, "it-admin"))).toBe("INVALID");
    await saveType(null, { nameEn: "IT Good", nameNl: "IT Good", nameFr: "IT Good", minutes: 25, cents: 3000 }, "it-admin");
    const good = await db.visitType.findFirstOrThrow({ where: { nameEn: "IT Good" } });
    await db.visitType.deleteMany({ where: { id: good.id } });

    const consult = await visitType("Guard", 30);
    const v = await vet("Mona", ["DOG", "CAT"]);
    const r = await room("GuardRoom", true);
    const email = mail();
    await raw(v.id, r.id, consult.id, email, at("2040-03-21", "10:00"), 30, { petName: "Cato", species: "CAT" });
    expect(await codeOf(setVetActive(v.id, false, "it-admin", now))).toBe("HAS_BOOKINGS");
    expect(await codeOf(setVetSpecies(v.id, ["DOG"], "it-admin", now))).toBe("HAS_BOOKINGS"); // a cat is booked with her
    await setVetSpecies(v.id, ["DOG", "CAT", "BIRD"], "it-admin", now); // adding is fine
    expect(await codeOf(setVetSpecies(v.id, [], "it-admin", now))).toBe("INVALID");
    expect(await codeOf(updateRoom(r.id, { active: false }, "it-admin", now))).toBe("HAS_BOOKINGS");
    expect(await codeOf(saveWorkDay(v.id, 3, { startMin: 11 * 60, endMin: 17 * 60, breakStart: null, breakEnd: null }, "it-admin", now))).toBe("HAS_BOOKINGS"); // Wednesday 10:00 would fall outside
    await saveWorkDay(v.id, 3, { startMin: 9 * 60, endMin: 17 * 60, breakStart: 12 * 60, breakEnd: 13 * 60 }, "it-admin", now);
    await saveWorkDay(v.id, 7, null, "it-admin", now);
    expect(await codeOf(saveWorkDay(v.id, 3, { startMin: 18 * 60, endMin: 9 * 60, breakStart: null, breakEnd: null }, "it-admin", now))).toBe("INVALID");
    expect(await codeOf(addTimeOff(v.id, "2040-03-21T09:00", "2040-03-21T11:00", "x", "it-admin"))).toBe("HAS_BOOKINGS");
    await addTimeOff(v.id, "2040-03-21T14:00", "2040-03-21T16:00", "x", "it-admin");
    expect(await codeOf(createVet("IT Bad Vet", [], "it-admin"))).toBe("INVALID");
    expect(await codeOf(createVet("IT Bad Vet", ["DOG", "DOG"], "it-admin"))).toBe("INVALID");
    const made = await createVet("IT New Vet", ["RABBIT"], "it-admin");
    expect(made.name).toBe("IT New Vet");
    const s = await stats(now);
    expect(s.upcoming).toBeGreaterThanOrEqual(1);
  });
});
