import "dotenv/config";
import pg from "pg";

const client = () => new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

async function withDb<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = client();
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** Removes what an e2e run created (the seed's own appointments keep the `seed-` prefix or the demo token). */
export async function cleanup() {
  await withDb(async (c) => {
    await c.query(`delete from "Appointment" where token not like 'seed-%' and token <> 'demo-appointment-token'`);
    await c.query(`delete from "Customer" where email like '%@e2e.example'`);
    await c.query(`delete from "TimeOff" where reason like 'E2E%'`);
    await c.query(`delete from "VisitType" where "nameEn" like 'E2E%'`);
    await c.query(`delete from "Vet" where name like 'E2E%'`);
    await c.query(`delete from "Room" where name like 'E2E%'`);
    await c.query(`delete from "Message" where name like 'E2E%'`);
  });
}

/** The database stores UTC wall time without a zone: send it as a plain string so the machine's own time zone cannot shift it. */
const utc = (d: Date) => d.toISOString().replace("Z", "");

async function helper(c: pg.Client) {
  const found = (await c.query(`select id from "Vet" where name = 'E2E Helper'`)).rows[0];
  if (found) return found.id as string;
  const id = "e2e-helper-vet";
  await c.query(`insert into "Vet" (id, slug, name, active) values ($1, 'e2e-helper', 'E2E Helper', false) on conflict do nothing`, [id]);
  return id;
}

/**
 * A confirmed appointment with a hidden helper vet in Consult 2, `offsetMin` minutes from now (negative = already started). Returns its token.
 * `type` is a visit type slug (default consult); `petName` is the animal's name.
 */
export async function insertAppointment(email: string, offsetMin: number, tag: string, o: { type?: string; petName?: string; emergency?: boolean } = {}): Promise<string> {
  return withDb(async (c) => {
    const stamp = Date.now().toString(36);
    const token = `e2e-${tag}-${stamp}`;
    const vet = await helper(c);
    const room = (await c.query(`select id from "Room" where slug = 'consult-2'`)).rows[0].id;
    const t = (await c.query(`select id, minutes, cents from "VisitType" where slug = $1`, [o.type ?? "consult"])).rows[0];
    const cust = (await c.query(`insert into "Customer" (id, email, name) values ($1, $2, 'E2E Customer') on conflict (email) do update set name = excluded.name returning id`, [`e2e-${tag}-${stamp}`, email])).rows[0].id;
    const pet = (await c.query(`insert into "Pet" (id, "customerId", name, species) values ($1, $2, $3, 'DOG') on conflict ("customerId", name) do update set name = excluded.name returning id`, [`p-${token}`, cust, o.petName ?? "Rex"])).rows[0].id;
    const start = new Date(Date.now() + offsetMin * 60_000);
    start.setUTCSeconds(0, 0);
    const end = new Date(start.getTime() + t.minutes * 60_000);
    const blocked = new Date(end.getTime() + 10 * 60_000);
    await c.query(
      `insert into "Appointment" (id, token, "vetId", "roomId", "customerId", "petId", "typeId", emergency, "startsAt", "endsAt", "blockedUntil", minutes, cents, status) values ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'CONFIRMED')`,
      [token, vet, room, cust, pet, t.id, o.emergency ?? false, utc(start), utc(end), utc(blocked), t.minutes, t.cents],
    );
    return token;
  });
}

const brussels = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(d);

/** The Brussels calendar day (YYYY-MM-DD) of an appointment token's start time. */
export async function appointmentDay(token: string): Promise<string> {
  return withDb(async (c) => brussels(new Date((await c.query(`select to_char("startsAt", 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as s from "Appointment" where token = $1`, [token])).rows[0].s)));
}

/** The Brussels day of the seeded time off (Dr. Janssens is away then). */
export async function timeOffDay(): Promise<string> {
  return withDb(async (c) => brussels(new Date((await c.query(`select to_char("startsAt", 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as s from "TimeOff" where reason = 'Congress' limit 1`)).rows[0].s)));
}
