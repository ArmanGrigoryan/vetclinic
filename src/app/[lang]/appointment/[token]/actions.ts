"use server";

import { redirect } from "next/navigation";
import { cancelByToken } from "@/lib/vet";
import { AppError } from "@/lib/svc";

export async function cancelAction(lang: string, token: string) {
  try {
    await cancelByToken(token);
  } catch (e) {
    if (e instanceof AppError) redirect(`/${lang}/appointment/${token}?err=${e.code}`);
    throw e;
  }
  redirect(`/${lang}/appointment/${token}?cancelled=1`);
}
