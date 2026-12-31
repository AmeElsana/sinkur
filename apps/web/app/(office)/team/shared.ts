export type Person = { id: string; kind: "employee" | "subcontractor"; name: string; company: string | null; email: string | null; phone: string | null; trades: string[]; specialties: string[]; serviceAreas: string[]; availability: Record<string, { start: string; end: string } | null>; active: boolean; assignmentKey: string; upcomingAppointments: number; clerkUserId: string | null; notes: string | null };
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const availabilityText = (a: Person["availability"]) => { const on = DAYS.filter((d) => a[d]); return on.length ? on.map((d) => `${d[0]!.toUpperCase()}${d.slice(1, 3)} ${a[d]!.start}–${a[d]!.end}`).join(", ") : "Not set"; };

