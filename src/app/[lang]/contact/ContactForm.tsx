"use client";

import { useActionState } from "react";
import { contactAction, type ContactState } from "./actions";

type Dict = Record<string, string>;

export function ContactForm({ lang, d, errors }: { lang: string; d: Dict; errors: Record<string, string> }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(contactAction.bind(null, lang), null);
  const msg = state?.error ? (errors[state.error] ?? errors.generic) : null;
  return (
    <form action={action} className="grid gap-4">
      <div><label className="label" htmlFor="name">{d.name}</label><input id="name" name="name" autoComplete="name" className="field" required minLength={2} maxLength={80} /></div>
      <div><label className="label" htmlFor="email">{d.email}</label><input id="email" name="email" type="email" autoComplete="email" className="field" required maxLength={120} /></div>
      <div><label className="label" htmlFor="topic">{d.topic}</label><input id="topic" name="topic" className="field" required minLength={2} maxLength={80} /></div>
      <div><label className="label" htmlFor="body">{d.body}</label><textarea id="body" name="body" className="field" required minLength={10} maxLength={1000} aria-describedby="b-hint" /><p id="b-hint" className="mt-1 text-xs text-muted">{d.bodyHint}</p></div>
      <div className="hp" aria-hidden><label htmlFor="website">{d.hp}</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
      {msg && <p className="err" role="alert" data-testid="contact-error">{msg}</p>}
      <p className="text-sm text-muted">{d.privacy}</p>
      <button className="btn w-fit" disabled={pending} data-testid="contact-submit">{pending ? d.submitting : d.submit}</button>
    </form>
  );
}
