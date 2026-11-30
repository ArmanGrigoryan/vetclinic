import Link from "next/link";

// Shown without a language context, so the message is given in all three languages.
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-4xl font-bold">404</h1>
      <p className="mt-3">Page not found · Pagina niet gevonden · Page introuvable</p>
      <Link href="/en" className="btn mt-6">Home</Link>
    </div>
  );
}
