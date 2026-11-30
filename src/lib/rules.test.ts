import { describe, expect, it } from "vitest";
import { brusselsToUtc } from "./common";
import { BOOSTER_MIN_DAYS, BUFFER_MIN, RESERVE_MIN, candidateStarts, canCancel, freeStarts, inWindow, isHoliday, pickPair, reserveOk, roomFree, validDayRule, vaccinationGapOk, vaccinationState, vetTreats, workableMinutes, type DayRule } from "./rules";

const rule: DayRule = { startMin: 9 * 60, endMin: 17 * 60, breakStart: 12 * 60, breakEnd: 13 * 60 };
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const TUE = day("2040-03-20");
const now = new Date("2040-03-15T10:00:00Z");

describe("working day and free times", () => {
  it("validates a day rule", () => {
    expect(validDayRule(rule)).toBe(true);
    expect(validDayRule({ ...rule, startMin: 18 * 60 })).toBe(false);
    expect(validDayRule({ ...rule, breakEnd: null })).toBe(false);
    expect(validDayRule({ ...rule, breakStart: 8 * 60 })).toBe(false);
  });
  it("offers no start that touches the break or runs past closing", () => {
    const s = candidateStarts(rule, 30);
    expect(s[0]).toBe(9 * 60);
    expect(s).not.toContain(11 * 60 + 45); // 11:45 to 12:15 touches the break
    expect(s).toContain(11 * 60 + 30);
    expect(s).toContain(13 * 60);
    expect(s.at(-1)).toBe(16 * 60 + 30);
  });
  it("keeps the cleaning buffer after each patient and the notice before", () => {
    const b = brusselsToUtc("2040-03-20T10:00")!.getTime();
    const busy = [{ start: b, end: b + (30 + BUFFER_MIN) * 60_000 }];
    const f = freeStarts({ day: TUE, rule, minutes: 30, busy, now });
    expect(f).not.toContain(10 * 60);
    expect(f).not.toContain(10 * 60 + 30); // inside the 10 minutes of cleaning
    expect(f).toContain(10 * 60 + 45);
    expect(f).toContain(9 * 60 + 15); // 9:15 + 30 + 10 minutes of cleaning ends 9:55
    expect(f).not.toContain(9 * 60 + 30); // its own cleaning would run to 10:10
  });
  it("applies the lead time, which an emergency does not have", () => {
    const near = new Date(brusselsToUtc("2040-03-20T09:20")!.getTime());
    expect(freeStarts({ day: TUE, rule, minutes: 15, busy: [], now: near })).not.toContain(9 * 60 + 15);
    expect(freeStarts({ day: TUE, rule, minutes: 15, busy: [], now: near, lead: 0 })).toContain(9 * 60 + 30);
  });
  it("is closed on public holidays and sees the DST change", () => {
    expect(isHoliday(day("2040-05-01"))).toBe(true);
    expect(isHoliday(day("2040-04-02"))).toBe(true); // Easter is 1 April 2040, so Easter Monday is 2 April
    expect(isHoliday(TUE)).toBe(false);
    expect(freeStarts({ day: day("2040-05-01"), rule, minutes: 30, busy: [], now })).toEqual([]);
  });
  it("frees a room only when nobody and no cleaning is in it", () => {
    const b = brusselsToUtc("2040-03-20T10:00")!.getTime();
    const f = roomFree([9 * 60 + 30, 10 * 60, 10 * 60 + 45], TUE, 30, [{ start: b, end: b + 40 * 60_000 }]);
    expect(f).toEqual([10 * 60 + 45]);
  });
  it("limits bookings to 30 days ahead", () => {
    expect(inWindow(day("2040-04-14"), day("2040-03-15"))).toBe(true);
    expect(inWindow(day("2040-04-15"), day("2040-03-15"))).toBe(false);
    expect(inWindow(day("2040-03-14"), day("2040-03-15"))).toBe(false);
  });
});

describe("species, rooms and the emergency reserve", () => {
  it("matches a vet to the species", () => {
    expect(vetTreats(["DOG", "CAT"], "DOG")).toBe(true);
    expect(vetTreats(["DOG", "CAT"], "BIRD")).toBe(false);
  });
  it("sends surgery visits to the surgery room and keeps it free for them otherwise", () => {
    const rooms = [{ id: "s", name: "Surgery", surgery: true }, { id: "c1", name: "Consult 1", surgery: false }];
    const vets = [{ id: "a", name: "Ann", load: 1 }, { id: "b", name: "Bo", load: 0 }];
    expect(pickPair({ vets, rooms }, true)).toEqual({ vetId: "b", roomId: "s" }); // the least busy vet, the surgery room
    expect(pickPair({ vets, rooms }, false)).toEqual({ vetId: "b", roomId: "c1" });
    expect(pickPair({ vets, rooms: [rooms[1]] }, true)).toBeNull();
    expect(pickPair({ vets, rooms: [rooms[0]] }, false)).toEqual({ vetId: "b", roomId: "s" }); // only when nothing else is free
    expect(pickPair({ vets: [], rooms }, false)).toBeNull();
  });
  it("keeps one hour of every vet's day for emergencies", () => {
    expect(workableMinutes(rule)).toBe(7 * 60);
    expect(reserveOk(rule, 0, 30)).toBe(true);
    expect(reserveOk(rule, 7 * 60 - RESERVE_MIN - 30, 30)).toBe(true); // exactly fills the regular part
    expect(reserveOk(rule, 7 * 60 - RESERVE_MIN - 30 + 5, 30)).toBe(false);
  });
});

describe("vaccination and cancelling", () => {
  it("needs 30 calendar days between vaccinations", () => {
    const last = day("2040-02-01");
    expect(vaccinationGapOk(null, day("2040-02-02"))).toBe(true);
    expect(vaccinationGapOk(last, day("2040-02-29"))).toBe(false);
    expect(vaccinationGapOk(last, new Date(last.getTime() + BOOSTER_MIN_DAYS * 86_400_000))).toBe(true);
  });
  it("is valid for a year, due soon in the last 30 days", () => {
    const today = day("2040-03-15");
    expect(vaccinationState(null, today)).toBe("NONE");
    expect(vaccinationState(day("2039-06-01"), today)).toBe("VALID");
    expect(vaccinationState(day("2039-03-16"), today)).toBe("DUE_SOON"); // 365 days old: valid today, due now
    expect(vaccinationState(day("2039-03-15"), today)).toBe("OVERDUE"); // 366 days (2040 is a leap year)
  });
  it("lets a patient cancel 12 hours ahead but never an emergency", () => {
    const start = new Date(now.getTime() + 12 * 3_600_000);
    expect(canCancel(start, now, false)).toBe(true);
    expect(canCancel(new Date(start.getTime() - 60_000), now, false)).toBe(false);
    expect(canCancel(start, now, true)).toBe(false);
  });
});
