/** Adds whole days to a Brussels `datetime-local` text ("2040-06-01T10:00") keeping the wall-clock time, so weekly sessions stay at 10:00 across summer/winter time. Returns "" for garbage. */
export function addDaysLocal(value: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return `${d.toISOString().slice(0, 10)}T${m[4]}:${m[5]}`;
}
