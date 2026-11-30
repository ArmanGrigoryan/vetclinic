export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
export const locales = ["en", "nl", "fr"] as const;
export type Lang = (typeof locales)[number];

/** hreflang alternates + canonical for a locale-relative path ("" for home). */
export function alternates(lang: Lang, path = "") {
  return {
    canonical: `/${lang}${path}`,
    languages: {
      en: `/en${path}`,
      nl: `/nl${path}`,
      fr: `/fr${path}`,
      "x-default": `/en${path}`,
    },
  };
}

export function formatPrice(cents: number, lang: Lang) {
  return new Intl.NumberFormat(lang === "en" ? "en-BE" : `${lang}-BE`, { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

export const pick = <T extends Record<string, unknown>>(row: T, base: string, lang: Lang) =>
  row[`${base}${lang === "en" ? "En" : lang === "nl" ? "Nl" : "Fr"}`] as string;

const TZ = "Europe/Brussels";
/** "Fri 1 May 2040, 19:00" in the visitor's language, Brussels time. */
export function formatWhen(d: Date, lang: Lang) {
  return new Intl.DateTimeFormat(`${lang}-BE`, { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);
}
export function formatTime(d: Date, lang: Lang) {
  return new Intl.DateTimeFormat(`${lang}-BE`, { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);
}
export function dayParts(d: Date, lang: Lang) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(`${lang}-BE`, { ...o, timeZone: TZ }).format(d);
  return { day: f({ day: "2-digit" }), month: f({ month: "short" }).replace(".", ""), weekday: f({ weekday: "short" }).replace(".", "") };
}
