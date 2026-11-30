type Fmt = { min: string; h: string; hOnly: string };

/** "45 min", "3 h" or "2 h 30 min" in the visitor's language (strings come from the dictionary's `fmt` group). */
export function dur(minutes: number, f: Fmt): string {
  if (minutes < 60) return f.min.replace("{n}", String(minutes));
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m === 0 ? f.hOnly.replace("{h}", String(h)) : f.h.replace("{h}", String(h)).replace("{m}", String(m));
}
