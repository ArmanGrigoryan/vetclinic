"use server";

import { redirect } from "next/navigation";
import { createAppointment } from "@/lib/vet";
import { AppError } from "@/lib/svc";

export type BookState = { error?: string; values?: { petName: string; reason: string; name: string; email: string; phone: string } } | null;

export async function bookAction(lang: string, _p: BookState, fd: FormData): Promise<BookState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  let token = "";
  try {
    token = (await createAppointment({ typeId: s("type"), species: s("species"), petName: s("petName"), reason: s("reason"), day: s("day"), startMin: s("startMin"), name: s("name"), email: s("email"), phone: s("phone"), website: String(fd.get("website") ?? "") })).token;
  } catch (e) {
    if (e instanceof AppError) return { error: e.code, values: { petName: s("petName"), reason: s("reason"), name: s("name"), email: s("email"), phone: s("phone") } }; // keep what was typed
    throw e;
  }
  redirect(`/${lang}/appointment/${token}?new=1`);
}
