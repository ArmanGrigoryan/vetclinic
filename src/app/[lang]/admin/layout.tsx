import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { adminItems } from "@/config";
import { requireUser } from "@/lib/session";
import { signOut } from "@/auth";

// Private staff area: never indexed.
export const metadata: Metadata = { title: "Staff", robots: { index: false, follow: false } };

export default async function AdminLayout({ children, params }: LayoutProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  const d = await getDictionary(lang);
  const n = d.admin.nav as Record<string, string>;
  async function out() {
    "use server";
    await signOut({ redirectTo: `/${lang}/login` });
  }
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 md:grid md:grid-cols-[210px_1fr] md:gap-8">
      <aside aria-label="Staff" className="mb-6 md:mb-0 no-print">
        <p className="mb-3 text-sm text-muted">{user.name} · {user.role}</p>
        <nav aria-label="Admin" className="flex flex-wrap gap-2 md:flex-col">
          {adminItems(user.role).map(([href, key]) => <Link key={href} href={`/${lang}/admin${href}`} className="side-link px-3 py-2 font-bold">{n[key]}</Link>)}
          <form action={out}><button className="side-link w-full px-3 py-2 text-left font-bold">{n.signOut}</button></form>
        </nav>
      </aside>
      <section className="min-w-0">{children}</section>
    </div>
  );
}
