type SP = Record<string, string | string[] | undefined>;

/** Shows the result of the last admin action: a translated error (from ?err=CODE&sku=…) or a success note. */
export function Flash({ sp, errors, ok, extra }: { sp: SP; errors: Record<string, string>; ok: string; extra?: string }) {
  const err = typeof sp.err === "string" ? sp.err : null;
  if (err) {
    const msg = (errors[err] ?? errors.INVALID).replace("{sku}", typeof sp.sku === "string" ? sp.sku : "");
    return <p className="err mt-3" role="alert" data-testid="flash-error">{msg}</p>;
  }
  if (extra) return <p className="mt-3 text-ok" role="status" data-testid="flash-ok">{extra}</p>;
  if (sp.ok || sp.created) return <p className="mt-3 text-ok" role="status" data-testid="flash-ok">{ok}</p>;
  return null;
}
