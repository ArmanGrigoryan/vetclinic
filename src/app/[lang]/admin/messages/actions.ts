"use server";

import { STAFF, run } from "@/lib/admin-run";
import { setMessageHandled } from "@/lib/messages";

export async function toggleMessageAction(lang: string, id: string, handled: boolean) {
  await run(lang, "/messages", STAFF, (a) => setMessageHandled(id, handled, a));
}
