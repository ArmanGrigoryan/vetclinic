// Shared pure helpers (no database): validation, slugs, calendar days, Brussels wall time and pagination.
// Every project's rules.ts imports from here and adds its own domain rules.

export const LANGS = ["en", "nl", "fr"] as const;
export type Locale = (typeof LANGS)[number];
export const asLocale = (l: string): Locale => (l === "nl" || l === "fr" ? l : "en");

// ---- Validation ----
export const validName = (s: string) => s.trim().length >= 2 && s.trim().length <= 80;
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.trim().length <= 120;
export const validPhone = (s: string) => s.trim() === "" || /^\+?[0-9 ()./-]{6,20}$/.test(s.trim());
export const validTopic = (s: string) => s.trim().length >= 2 && s.trim().length <= 80;
export const validMessageBody = (s: string) => s.trim().length >= 10 && s.trim().length <= 1000;
export const validNote = (s: string) => s.trim().length >= 2 && s.trim().length <= 500;
export const validSlug = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 60;
/** Bots fill hidden fields: any value in the honeypot means the request is dropped as spam. */
export const isSpam = (honeypot: string | null | undefined) => (honeypot ?? "").trim() !== "";

/** Lowercase, accent-free, hyphenated slug ("Élise & Tom" -> "elise-tom"). */
export function slugify(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
}

// ---- Calendar days (UTC-midnight Dates so a time zone can never shift a day) ----
export const dayString = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** Parses a strict calendar day; null for garbage or days that do not exist ("2040-02-30"). */
export function parseDay(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return dayString(d) === s.trim() ? d : null;
}
/** Today as a UTC-midnight date in the given time zone. */
export function todayIn(now: Date, tz = "Europe/Brussels"): Date {
  return parseDay(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now))!;
}
/** Weekday of a UTC-midnight day: 1 = Monday ... 7 = Sunday. */
export const weekdayOf = (day: Date) => ((day.getUTCDay() + 6) % 7) + 1;

// ---- Brussels wall time <-> UTC (handles summer/winter time and rejects times inside the spring gap) ----
export const TZ = "Europe/Brussels";
function offsetMs(utcMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(utcMs / 1000) * 1000;
}
/** "2040-06-01T10:00" (Brussels wall time, as a datetime-local input gives it) -> UTC Date; null when invalid or non-existent. */
export function brusselsToUtc(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - offsetMs(guess);
  utc = guess - offsetMs(utc);
  return brusselsInput(new Date(utc)) === value.trim() ? new Date(utc) : null;
}
export function brusselsInput(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const formatMinute = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function parseTime(s: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

// ---- Lists ----
export function paginate(total: number, page: number, per: number) {
  const pages = Math.max(1, Math.ceil(total / per));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { page: p, pages, skip: (p - 1) * per, take: per };
}
