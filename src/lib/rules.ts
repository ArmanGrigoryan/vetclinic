// Pure rules for the veterinary clinic (no database): which vet treats which species, which room a visit needs, free times (a vet AND a room must be
// free, the cleaning buffer after each patient counts), the emergency reserve every vet keeps each day, the vaccination gap and the cancel window.
import { addDays, brusselsToUtc, dayString, formatMinute } from "@/lib/common";

export const STEP_MIN = 15;
export const LEAD_MIN = 60; // regular visits need an hour of notice; emergencies need none
export const MAX_DAYS = 30;
export const CANCEL_HOURS = 12;
export const BUFFER_MIN = 10; // cleaning time after each patient, for the vet and the room
export const MAX_OPEN = 3;
export const RESERVE_MIN = 60; // each vet keeps this many minutes a day free for emergencies; regular visits cannot use them
export const BOOSTER_MIN_DAYS = 30; // a vaccination needs at least this many calendar days after the previous one
export const VACCINATION_VALID_DAYS = 365;

export const SPECIES = ["DOG", "CAT", "RABBIT", "BIRD", "EXOTIC"] as const;
export type Species = (typeof SPECIES)[number];
export const validSpecies = (s: string): s is Species => (SPECIES as readonly string[]).includes(s);

// ---- Belgian public holidays (closed) ----
export function easter(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}
export function isHoliday(day: Date): boolean {
  const fixed = [[1, 1], [5, 1], [7, 21], [8, 15], [11, 1], [11, 11], [12, 25]];
  if (fixed.some(([m, d]) => day.getUTCMonth() + 1 === m && day.getUTCDate() === d)) return true;
  const e = easter(day.getUTCFullYear());
  return [1, 39, 50].some((n) => addDays(e, n).getTime() === day.getTime());
}
export const inWindow = (day: Date, today: Date) => day.getTime() >= today.getTime() && day.getTime() <= addDays(today, MAX_DAYS).getTime();

// ---- Which vet, which room ----
export const vetTreats = (species: readonly string[], sp: Species) => species.includes(sp);
/** A surgery visit needs the surgery room; an ordinary visit takes an ordinary room and only uses the surgery room when no other is free. */
export const roomFits = (surgery: boolean, needsSurgery: boolean) => (needsSurgery ? surgery : true);

export type Free = { vets: { id: string; name: string; load: number }[]; rooms: { id: string; name: string; surgery: boolean }[] };
/** The least busy vet (then by name) and the most suitable room. Null when no vet and room are free together. */
export function pickPair(free: Free, needsSurgery: boolean): { vetId: string; roomId: string } | null {
  const v = [...free.vets].sort((a, b) => a.load - b.load || a.name.localeCompare(b.name))[0];
  const r = free.rooms.filter((x) => roomFits(x.surgery, needsSurgery)).sort((a, b) => Number(a.surgery) - Number(b.surgery) || a.name.localeCompare(b.name))[0];
  return v && r ? { vetId: v.id, roomId: r.id } : null;
}

// ---- Working day and free times ----
export type DayRule = { startMin: number; endMin: number; breakStart: number | null; breakEnd: number | null };
export type Busy = { start: number; end: number }; // absolute milliseconds, the cleaning buffer included

export function validDayRule(r: DayRule): boolean {
  if (!Number.isInteger(r.startMin) || !Number.isInteger(r.endMin) || r.startMin < 0 || r.endMin > 1440 || r.startMin >= r.endMin) return false;
  if (r.breakStart == null && r.breakEnd == null) return true;
  return r.breakStart != null && r.breakEnd != null && r.breakStart >= r.startMin && r.breakEnd <= r.endMin && r.breakStart < r.breakEnd;
}
/** Minutes a vet actually sees patients in a day (the break does not count). */
export const workableMinutes = (r: DayRule) => r.endMin - r.startMin - (r.breakStart != null && r.breakEnd != null ? r.breakEnd - r.breakStart : 0);
/** Regular visits may only use what is left after the emergency reserve. `booked` is the minutes of regular visits already on that vet's day. */
export const reserveOk = (rule: DayRule, booked: number, minutes: number) => booked + minutes <= workableMinutes(rule) - RESERVE_MIN;

/** Start minutes where the visit itself (without the cleaning buffer) fits in the working day and does not touch the break. */
export function candidateStarts(rule: DayRule, minutes: number): number[] {
  if (!validDayRule(rule) || minutes <= 0) return [];
  const out: number[] = [];
  for (let t = rule.startMin; t + minutes <= rule.endMin; t += STEP_MIN) {
    const hitsBreak = rule.breakStart != null && rule.breakEnd != null && t < rule.breakEnd && rule.breakStart < t + minutes;
    if (!hitsBreak) out.push(t);
  }
  return out;
}
/** Free start minutes of one vet on one Brussels day: the visit plus the buffer must not touch a busy interval. `lead` is the notice in minutes. */
export function freeStarts(o: { day: Date; rule: DayRule | null; minutes: number; busy: Busy[]; now: Date; lead?: number }): number[] {
  if (!o.rule || isHoliday(o.day)) return [];
  const ds = dayString(o.day);
  const earliest = o.now.getTime() + (o.lead ?? LEAD_MIN) * 60_000;
  return candidateStarts(o.rule, o.minutes).filter((t) => {
    const start = brusselsToUtc(`${ds}T${formatMinute(t)}`);
    if (!start) return false;
    const s = start.getTime();
    const e = s + (o.minutes + BUFFER_MIN) * 60_000;
    return s >= earliest && !o.busy.some((b) => s < b.end && b.start < e);
  });
}
/** A room has no working hours of its own: it is free whenever no patient (and no cleaning) is in it. */
export function roomFree(starts: number[], day: Date, minutes: number, busy: Busy[]): number[] {
  const ds = dayString(day);
  return starts.filter((t) => {
    const start = brusselsToUtc(`${ds}T${formatMinute(t)}`);
    if (!start) return false;
    const s = start.getTime(), e = s + (minutes + BUFFER_MIN) * 60_000;
    return !busy.some((b) => s < b.end && b.start < e);
  });
}

// ---- Vaccination ----
const dayDiff = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86_400_000);
/** `last` and `day` are Brussels calendar days (UTC midnight dates). Null last = never vaccinated here. */
export function vaccinationGapOk(last: Date | null, day: Date): boolean {
  return last == null || dayDiff(day, last) >= BOOSTER_MIN_DAYS;
}
export type VaccState = "NONE" | "VALID" | "DUE_SOON" | "OVERDUE";
/** Valid for a year; "due soon" in the last 30 days. */
export function vaccinationState(last: Date | null, today: Date): VaccState {
  if (!last) return "NONE";
  const left = VACCINATION_VALID_DAYS - dayDiff(today, last);
  return left < 0 ? "OVERDUE" : left <= 30 ? "DUE_SOON" : "VALID";
}

/** Online cancelling needs 12 hours; emergencies are changed by phone only. */
export const canCancel = (startsAt: Date, now: Date, emergency: boolean) => !emergency && startsAt.getTime() - now.getTime() >= CANCEL_HOURS * 3_600_000;
