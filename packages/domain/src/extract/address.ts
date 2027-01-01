/** US street address parsing and normalization for property and unit matching. Deterministic, no lookups. */

const SUFFIXES: Record<string, string> = {
  street: "ST", st: "ST", avenue: "AVE", ave: "AVE", av: "AVE", road: "RD", rd: "RD", drive: "DR", dr: "DR", lane: "LN", ln: "LN",
  court: "CT", ct: "CT", boulevard: "BLVD", blvd: "BLVD", place: "PL", pl: "PL", terrace: "TER", ter: "TER", circle: "CIR", cir: "CIR",
  parkway: "PKWY", pkwy: "PKWY", highway: "HWY", hwy: "HWY", way: "WAY", square: "SQ", sq: "SQ", trail: "TRL", trl: "TRL", pike: "PIKE",
  loop: "LOOP", run: "RUN", row: "ROW", crossing: "XING", xing: "XING",
};
const DIRECTIONS: Record<string, string> = { north: "N", n: "N", south: "S", s: "S", east: "E", e: "E", west: "W", w: "W", northeast: "NE", ne: "NE", northwest: "NW", nw: "NW", southeast: "SE", se: "SE", southwest: "SW", sw: "SW" };
const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const SUFFIX_RE = Object.keys(SUFFIXES).join("|");
const UNIT_RE = /(?:,\s*|\s+)(?:apt\.?|apartment|unit|suite|ste\.?|#|no\.?|bldg\.?\s*\w+\s*,?\s*(?:apt\.?|unit)?)\s*#?\s*([A-Z0-9][A-Z0-9-]{0,7})\b/i;

export type ParsedAddress = {
  line1: string;
  unit: string | null;
  city: string | null;
  state: string | null;
  postal: string | null;
  /** Building key: normalized street line + ZIP. Units at the same building share it. */
  buildingKey: string;
  /** Building key plus unit. Distinct units never share a key. */
  unitKey: string;
};

export function normalizeUnit(raw: string | null | undefined) {
  if (!raw) return null;
  const v = raw.toUpperCase().replace(/^(?:APT|APARTMENT|UNIT|SUITE|STE|NO)\.?\s*/i, "").replace(/^#\s*/, "").replace(/[^A-Z0-9-]/g, "");
  return v || null;
}

export function normalizeStreet(line: string) {
  const words = line.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim().split(" ");
  return words.map((w, i) => {
    const lower = w.toLowerCase();
    if (i === words.length - 1 && SUFFIXES[lower]) return SUFFIXES[lower];
    if (SUFFIXES[lower] && i > 0 && i < words.length - 1 && DIRECTIONS[words[i + 1]!.toLowerCase()]) return SUFFIXES[lower];
    if (DIRECTIONS[lower] && (i === 1 || i === words.length - 1)) return DIRECTIONS[lower];
    return w.toUpperCase();
  }).join(" ");
}

/**
 * Finds the first street address in free text: "1234 Oak Street, Apt 2B, Annandale, VA 22003".
 * Returns null when there is no street number + street name + suffix.
 */
export function parseAddress(text: string): ParsedAddress | null {
  const re = new RegExp(`\\b(\\d{1,6}[A-Z]?\\s+(?:[NSEW]\\.?\\s+|(?:north|south|east|west)\\s+)?(?:[A-Za-z0-9'.-]+\\s+){0,4}?(?:${SUFFIX_RE})\\b\\.?(?:\\s+(?:[NSEW]{1,2}|north|south|east|west)\\b)?)`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const line1 = normalizeStreet(m[1]!);
  const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 140).split(/\r?\n\s*\r?\n/)[0]!.replace(/\r?\n/g, ", ");
  const unitMatch = UNIT_RE.exec(rest.slice(0, 40));
  const unit = normalizeUnit(unitMatch?.[1]);
  const afterUnit = unitMatch ? rest.slice(unitMatch.index + unitMatch[0].length) : rest;
  const csz = /^[\s,]*([A-Za-z][A-Za-z .'-]{1,40}?)\s*,\s*([A-Za-z]{2})\.?\s+(\d{5})(?:-\d{4})?\b/.exec(afterUnit) ?? /^[\s,]*([A-Za-z][A-Za-z .'-]{1,40}?)\s+([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?\b/.exec(afterUnit);
  const state = csz && STATES.has(csz[2]!.toUpperCase()) ? csz[2]!.toUpperCase() : null;
  const city = csz && state ? csz[1]!.trim().replace(/\s+/g, " ").toUpperCase() : null;
  const postal = csz && state ? csz[3]! : (/\b(\d{5})(?:-\d{4})?\b/.exec(afterUnit.slice(0, 60))?.[1] ?? null);
  const buildingKey = `${line1}|${postal ?? city ?? ""}`;
  return { line1, unit, city, state, postal, buildingKey, unitKey: `${buildingKey}|${unit ?? ""}` };
}

/** Same building? (Units may differ.) */
export function sameBuilding(a: ParsedAddress, b: ParsedAddress) {
  if (a.line1 !== b.line1) return false;
  if (a.postal && b.postal) return a.postal === b.postal;
  if (a.city && b.city) return a.city === b.city;
  return true;
}

/**
 * Unit-level match. Distinct units never match. If one side has a unit and the other does not, the result is
 * "uncertain" so a person decides; Sinkur never guesses that a building-level request belongs to one unit.
 */
export function unitMatch(a: ParsedAddress, b: ParsedAddress): "same" | "different" | "uncertain" {
  if (!sameBuilding(a, b)) return "different";
  if (a.unit && b.unit) return a.unit === b.unit ? "same" : "different";
  if (!a.unit && !b.unit) return "same";
  return "uncertain";
}
