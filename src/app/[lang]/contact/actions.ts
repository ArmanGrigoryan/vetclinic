"use server";

import { redirect } from "next/navigation";
import { asLocale } from "@/lib/common";
import { createMessage } from "@/lib/messages";
import { AppError } from "@/lib/svc";

export type ContactState = { error?: string } | null;

export async function contactAction(lang: string, _prev: ContactState, fd: FormData): Promise<ContactState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const l = asLocale(lang);
  try {
    await createMessage({ name: s("name"), email: s("email"), topic: s("topic"), body: s("body"), locale: l, website: s("website") });
  } catch (e) {
    if (e instanceof AppError) return { error: e.code };
    throw e;
  }
  redirect(`/${l}/contact/thanks`);
}
