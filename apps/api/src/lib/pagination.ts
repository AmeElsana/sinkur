export function parseLimit(raw: string | undefined, fallback = 25, max = 100): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/** Cursor format: `ISO8601|uuid` for `(createdAt desc, id desc)` paging. */
export function parseTimeIdCursor(
  raw: string | undefined,
): { at: Date; id: string } | null {
  if (!raw?.trim()) return null;
  const sep = raw.lastIndexOf("|");
  if (sep <= 0) return null;
  const at = new Date(raw.slice(0, sep));
  const id = raw.slice(sep + 1);
  if (Number.isNaN(at.getTime()) || !id) return null;
  return { at, id };
}

export function encodeTimeIdCursor(at: Date, id: string): string {
  return `${at.toISOString()}|${id}`;
}