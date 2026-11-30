import Link from "next/link";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { brand, publicNav } from "@/config";
import type { Lang } from "@/lib/site";
import { LangSwitcher } from "./LangSwitcher";

export function Header({ lang, dict }: { lang: Lang; dict: Dictionary }) {
  const nav = dict.nav as Record<string, string>;
  return (
    <header className="site-header no-print">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 gap-y-2 px-4 py-3">
        <Link href={`/${lang}`} className="brand display flex items-center gap-2 text-2xl" aria-label={brand.name}>
          <span aria-hidden className="brand-mark">{brand.initial}</span>{brand.name}
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {publicNav.map((l) => <Link key={l.path} href={`/${lang}${l.path}`} className="nav-link py-2 font-bold">{nav[l.key]}</Link>)}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Link href={`/${lang}/contact`} className="btn btn-accent !min-h-[40px] !px-4 text-sm">{nav.contact}</Link>
          <LangSwitcher lang={lang} label={nav.language} />
        </div>
      </div>
    </header>
  );
}
