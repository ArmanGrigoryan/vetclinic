import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { addDays, brusselsToUtc, dayString, todayIn, weekdayOf } from "../src/lib/common";
import { BUFFER_MIN, isHoliday } from "../src/lib/rules";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });
const at = (day: Date, minute: number) => brusselsToUtc(`${dayString(day)}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`)!;

// [slug, EN, NL, FR, minutes, cents, needsSurgery, isVaccination, emergency]
const T: [string, string, string, string, number, number, boolean, boolean, boolean][] = [
  ["consult", "Consultation", "Raadpleging", "Consultation", 20, 4500, false, false, false],
  ["vaccination", "Vaccination", "Vaccinatie", "Vaccination", 15, 3800, false, true, false],
  ["checkup", "Full check-up", "Volledige check-up", "Bilan complet", 30, 5500, false, false, false],
  ["dental", "Dental cleaning", "Tandreiniging", "Détartrage", 45, 12000, true, false, false],
  ["emergency", "Emergency visit", "Spoedbezoek", "Visite d'urgence", 30, 9500, false, false, true],
];

async function main() {
  await db.activityLog.deleteMany();
  await db.message.deleteMany();
  await db.appointment.deleteMany();
  await db.pet.deleteMany();
  await db.timeOff.deleteMany();
  await db.workDay.deleteMany();
  await db.customer.deleteMany();
  await db.vet.deleteMany();
  await db.room.deleteMany();
  await db.visitType.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@vetclinic.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "staff@vetclinic.demo", name: "Demo Assistant", passwordHash: hash, role: "STAFF" } });

  const today = todayIn(new Date());
  const days: Date[] = [];
  for (let d = 3; days.length < 3 && d < 40; d++) {
    const day = addDays(today, d);
    if (weekdayOf(day) >= 2 && weekdayOf(day) <= 5 && !isHoliday(day)) days.push(day); // Tuesday to Friday: both vets work
  }
  const ty: Record<string, { id: string; minutes: number; cents: number; emergency: boolean }> = {};
  for (const [i, [slug, en, nl, fr, minutes, cents, needsSurgery, isVaccination, emergency]] of T.entries()) {
    const t = await db.visitType.create({ data: { slug, nameEn: en, nameNl: nl, nameFr: fr, minutes, cents, needsSurgery, isVaccination, emergency, position: i * 10 } });
    ty[slug] = { id: t.id, minutes, cents, emergency };
  }
  const peeters = await db.vet.create({ data: { slug: "dr-peeters", name: "Dr. Peeters", species: { create: [{ species: "DOG" }, { species: "CAT" }, { species: "RABBIT" }] } } });
  const janssens = await db.vet.create({ data: { slug: "dr-janssens", name: "Dr. Janssens", species: { create: [{ species: "DOG" }, { species: "CAT" }, { species: "BIRD" }, { species: "EXOTIC" }] } } });
  await db.workDay.createMany({ data: [1, 2, 3, 4, 5].map((weekday) => ({ vetId: peeters.id, weekday, startMin: 8 * 60 + 30, endMin: 17 * 60, breakStart: 12 * 60, breakEnd: 13 * 60 })) });
  await db.workDay.createMany({ data: [2, 3, 4, 5, 6].map((weekday) => ({ vetId: janssens.id, weekday, startMin: 9 * 60, endMin: 18 * 60, breakStart: 13 * 60, breakEnd: 14 * 60 })) });
  const c1 = await db.room.create({ data: { slug: "consult-1", name: "Consult 1" } });
  await db.room.create({ data: { slug: "consult-2", name: "Consult 2" } });
  const surgery = await db.room.create({ data: { slug: "surgery", name: "Surgery", surgery: true } });

  const mk = async (owner: string, email: string, pet: string, species: "DOG" | "CAT" | "RABBIT" | "BIRD" | "EXOTIC", last: Date | null, token: string | null, vetId: string, roomId: string, start: Date | null, type: string, status: "CONFIRMED" | "COMPLETED") => {
    const c = await db.customer.upsert({ where: { email }, update: {}, create: { email, name: owner } });
    const p = await db.pet.create({ data: { customerId: c.id, name: pet, species, lastVaccinatedAt: last } });
    if (!token || !start) return;
    const t = ty[type];
    const end = new Date(start.getTime() + t.minutes * 60_000);
    await db.appointment.create({ data: { token, vetId, roomId, customerId: c.id, petId: p.id, typeId: t.id, emergency: t.emergency, startsAt: start, endsAt: end, blockedUntil: new Date(end.getTime() + BUFFER_MIN * 60_000), minutes: t.minutes, cents: t.cents, status } });
  };
  await mk("Demo Owner", "demo@example.com", "Rex", "DOG", null, "demo-appointment-token", peeters.id, c1.id, at(days[0], 10 * 60), "consult", "CONFIRMED");
  await mk("Carla Cat", "carla@example.com", "Mia", "CAT", at(addDays(today, -380), 600), "seed-dental", janssens.id, surgery.id, at(days[1], 9 * 60 + 30), "dental", "CONFIRMED");
  await mk("Rik Rabbit", "rik@example.com", "Bram", "RABBIT", at(addDays(today, -340), 600), null, peeters.id, c1.id, null, "consult", "COMPLETED");
  await mk("Past Pieter", "pieter@example.com", "Luna", "DOG", at(addDays(today, -9), 10 * 60), "seed-past", peeters.id, c1.id, at(addDays(today, -9), 10 * 60), "vaccination", "COMPLETED");
  await db.timeOff.create({ data: { vetId: janssens.id, startsAt: at(days[2], 9 * 60), endsAt: at(days[2], 18 * 60), reason: "Congress" } });
  console.log("Seeded.");
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
