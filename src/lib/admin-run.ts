import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, type Role } from "@/lib/session";
import { AppError } from "@/lib/svc";

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const on = (fd: FormData, k: string) => fd.get(k) === "on";
export const STAFF: Role[] = ["OWNER", "STAFF"];

/**
 * Runs an admin service call as the signed-in user. An AppError becomes `?err=CODE` (shown as a translated message), a numeric result
 * becomes `&{flag}=n` (for "n people moved up" style notes). Success redirects with `?ok=1`.
 */
export async function run(lang: string, path: string, roles: Role[] | undefined, fn: (actor: string, userId: string) => Promise<unknown>, o: { after?: string; flag?: string } = {}) {
  const user = await requireUser(lang, roles);
  const sep = path.includes("?") ? "&" : "?";
  let extra = "";
  try {
    const r = await fn(user.email, user.id);
    if (typeof r === "number" && r > 0) extra = `&${o.flag ?? "n"}=${r}`;
  } catch (e) {
    if (e instanceof AppError) redirect(`/${lang}/admin${path}${sep}err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${o.after ?? path}${o.after ? "?ok=1" : `${sep}ok=1`}${extra}`);
}
