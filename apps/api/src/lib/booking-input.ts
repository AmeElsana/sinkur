export const businessZone = () => process.env.SINKUR_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;

// Compare both sides of a possible offset change. Zero matches means a skipped
// clock time and two matches means a repeated time.
export function instant(day: string, time: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^\d\d:\d\d$/.test(time)) return null;
  const local = Date.parse(day + "T" + time + ":00Z");
  if (!Number.isFinite(local)) return null;
  const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
  const wall = (ms: number) => fmt.format(ms).replace(" ", "T");
  const matches = new Set<number>();
  for (const sample of [local - 86400000, local, local + 86400000]) {
    const candidate = local - (Date.parse(wall(sample) + ":00Z") - sample);
    if (Number.isFinite(candidate) && wall(candidate) === day + "T" + time) matches.add(candidate);
  }
  return matches.size === 1 ? [...matches][0]! : null;
}

export function windows(value: unknown, zone: string, future = true) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return null;
  const result: { date: string; start: string; end: string }[] = [];
  for (const w of value) {
    if (!w || ![w.date,w.start,w.end].every(v => typeof v === "string")) return null;
    const start = instant(w.date, w.start, zone), end = instant(w.date, w.end, zone);
    if (!start || !end || end <= start || (future && start <= Date.now())) return null;
    if (result.some(x => x.date === w.date && x.start < w.end && x.end > w.start)) return null;
    result.push({ date: w.date, start: w.start, end: w.end });
  }
  return result;
}

const clean = (v: unknown, max = 120) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";

export function intake(body: Record<string, unknown>, zone: string, future = true) {
  const name = clean(body.name), email = clean(body.email, 254).toLowerCase(), phone = clean(body.phone, 32);
  const service = clean(body.service), description = clean(body.description, 1500);
  const a = body.address as Record<string, unknown> | undefined;
  const address = { street: clean(a?.street, 200), unit: clean(a?.unit, 50), city: clean(a?.city),
    region: clean(a?.region), postalCode: clean(a?.postalCode, 20) };
  const preferred = windows(body.windows, zone, future);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[\d+ ().-]+$/.test(phone)
    || phone.replace(/\D/g,"").length < 7 || !service || !description || !address.street
    || !address.city || !address.region || !address.postalCode || (a?.unit && !address.unit) || !preferred) return null;
  return { name, email, phone, address, service, description, windows: preferred };
}
