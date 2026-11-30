import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { ContactForm } from "./ContactForm";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/contact">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.contact.title, description: d.contact.lead, alternates: alternates(lang, "/contact") };
}

export default async function Contact({ params }: PageProps<"/[lang]/contact">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="mt-2 text-5xl">{d.contact.title}</h1>
      <p className="mt-3 text-lg text-muted">{d.contact.lead}</p>
      <div className="mt-8"><ContactForm lang={lang} d={d.contact} errors={d.conterr} /></div>
    </div>
  );
}
