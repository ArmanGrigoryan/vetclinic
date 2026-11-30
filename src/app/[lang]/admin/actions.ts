"use server";

import { on, run, str } from "@/lib/admin-run";
import { parseTime } from "@/lib/common";
import type { DayRule } from "@/lib/rules";
import { addTimeOff, createRoom, createVet, removeTimeOff, saveType, saveWorkDay, setStatus, setTypeActive, setVetActive, setVetSpecies, updateRoom } from "@/lib/vet";
import { AppError } from "@/lib/svc";

const ALL = ["OWNER", "STAFF"] as ("OWNER" | "STAFF")[];

export async function statusAction(lang: string, id: string, to: "COMPLETED" | "NO_SHOW" | "CANCELLED", day: string) {
  await run(lang, `/appointments?day=${day}`, ALL, (actor) => setStatus(id, to, actor));
}

export async function createVetAction(lang: string, fd: FormData) {
  await run(lang, "/team", ["OWNER"], (actor) => createVet(str(fd, "name"), fd.getAll("species").map(String), actor));
}
export async function vetActiveAction(lang: string, id: string, active: boolean) {
  await run(lang, "/team", ["OWNER"], (actor) => setVetActive(id, active, actor));
}
export async function vetSpeciesAction(lang: string, id: string, fd: FormData) {
  await run(lang, "/team", ["OWNER"], (actor) => setVetSpecies(id, fd.getAll("species").map(String), actor));
}
export async function createRoomAction(lang: string, fd: FormData) {
  await run(lang, "/team", ["OWNER"], (actor) => createRoom(str(fd, "name"), on(fd, "surgery"), actor));
}
export async function roomActiveAction(lang: string, id: string, active: boolean) {
  await run(lang, "/team", ["OWNER"], (actor) => updateRoom(id, { active }, actor));
}
export async function roomSurgeryAction(lang: string, id: string, surgery: boolean) {
  await run(lang, "/team", ["OWNER"], (actor) => updateRoom(id, { surgery }, actor));
}
/** Seven rows of start/end/break times. Everything is checked first, so a typo changes nothing. */
export async function workDaysAction(lang: string, vetId: string, fd: FormData) {
  await run(lang, "/team", ["OWNER"], async (actor) => {
    const rules: [number, DayRule | null][] = [];
    for (let w = 1; w <= 7; w++) {
      const [s, e, bs, be] = ["s", "e", "bs", "be"].map((k) => str(fd, `${k}${w}`));
      if (!s && !e) { rules.push([w, null]); continue; }
      const start = parseTime(s), end = parseTime(e);
      const hasBreak = bs !== "" || be !== "";
      const b1 = hasBreak ? parseTime(bs) : null, b2 = hasBreak ? parseTime(be) : null;
      if (start == null || end == null || (hasBreak && (b1 == null || b2 == null))) throw new AppError("INVALID");
      rules.push([w, { startMin: start, endMin: end, breakStart: b1, breakEnd: b2 }]);
    }
    for (const [w, rule] of rules) await saveWorkDay(vetId, w, rule, actor);
  });
}
export async function timeOffAction(lang: string, vetId: string, fd: FormData) {
  await run(lang, "/team", ["OWNER"], (actor) => addTimeOff(vetId, str(fd, "from"), str(fd, "to"), str(fd, "reason"), actor));
}
export async function removeTimeOffAction(lang: string, id: string) {
  await run(lang, "/team", ["OWNER"], (actor) => removeTimeOff(id, actor));
}

const euros = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
export async function saveTypeAction(lang: string, id: string | null, fd: FormData) {
  await run(lang, "/types", ["OWNER"], (actor) => saveType(id, { nameEn: str(fd, "nameEn"), nameNl: str(fd, "nameNl"), nameFr: str(fd, "nameFr"), minutes: str(fd, "minutes"), cents: euros(str(fd, "price")), needsSurgery: on(fd, "needsSurgery"), isVaccination: on(fd, "isVaccination"), emergency: on(fd, "emergency") }, actor));
}
export async function typeActiveAction(lang: string, id: string, active: boolean) {
  await run(lang, "/types", ["OWNER"], (actor) => setTypeActive(id, active, actor));
}
