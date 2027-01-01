/**
 * Trade catalog shared by onboarding, dashboard presets and deterministic
 * email classification. Keywords are matched case-insensitively on word
 * boundaries; they describe work, never payment or completion.
 */
export const TRADE_IDS = [
  "general_contracting",
  "remodeling",
  "property_maintenance",
  "plumbing",
  "electrical",
  "hvac",
  "painting",
  "carpentry",
  "flooring",
  "roofing",
  "landscaping",
  "cleaning",
  "appliance_repair",
  "pest_control",
  "handyman",
] as const;

export type TradeId = (typeof TRADE_IDS)[number];

export type TradeDefinition = {
  id: TradeId;
  label: string;
  keywords: string[];
};

export const TRADES: readonly TradeDefinition[] = [
  { id: "general_contracting", label: "General contracting", keywords: ["general contractor", "contractor", "renovation", "build out", "permit", "inspection"] },
  { id: "remodeling", label: "Remodeling", keywords: ["remodel", "kitchen", "bathroom", "basement", "renovation", "tile", "cabinet", "countertop", "demolition"] },
  { id: "property_maintenance", label: "Property maintenance", keywords: ["maintenance", "work order", "unit", "tenant", "turnover", "make ready", "punch list", "repair"] },
  { id: "plumbing", label: "Plumbing", keywords: ["plumbing", "plumber", "leak", "drain", "clog", "faucet", "toilet", "water heater", "pipe", "valve", "sewer"] },
  { id: "electrical", label: "Electrical", keywords: ["electrical", "electrician", "outlet", "breaker", "wiring", "panel", "lighting", "switch", "gfci"] },
  { id: "hvac", label: "Heating and cooling", keywords: ["hvac", "furnace", "air conditioner", "air conditioning", "heat pump", "thermostat", "no heat", "no cooling", "compressor", "ductwork"] },
  { id: "painting", label: "Painting", keywords: ["paint", "painting", "repaint", "drywall", "patch", "primer", "touch up", "wall repair"] },
  { id: "carpentry", label: "Carpentry", keywords: ["carpentry", "trim", "door", "framing", "deck", "stairs", "baseboard", "cabinet"] },
  { id: "flooring", label: "Flooring", keywords: ["flooring", "carpet", "laminate", "vinyl plank", "hardwood", "tile floor", "subfloor"] },
  { id: "roofing", label: "Roofing", keywords: ["roof", "roofing", "shingle", "gutter", "flashing", "roof leak"] },
  { id: "landscaping", label: "Landscaping", keywords: ["landscaping", "lawn", "mulch", "irrigation", "sprinkler", "tree", "snow removal"] },
  { id: "cleaning", label: "Cleaning", keywords: ["cleaning", "janitorial", "deep clean", "move out clean", "pressure wash"] },
  { id: "appliance_repair", label: "Appliance repair", keywords: ["appliance", "dishwasher", "refrigerator", "washer", "dryer", "oven", "range", "microwave", "disposal"] },
  { id: "pest_control", label: "Pest control", keywords: ["pest", "exterminator", "rodent", "termite", "bed bugs", "roaches"] },
  { id: "handyman", label: "Handyman", keywords: ["handyman", "odd jobs", "install", "mount", "repair", "fix"] },
];

export const TEAM_SIZES = ["solo", "2-5", "6-15", "16-50", "51+"] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

export const TEAM_SIZE_LABELS: Record<TeamSize, string> = {
  solo: "Just me",
  "2-5": "2–5 people",
  "6-15": "6–15 people",
  "16-50": "16–50 people",
  "51+": "More than 50",
};

export function isTradeId(value: unknown): value is TradeId {
  return typeof value === "string" && (TRADE_IDS as readonly string[]).includes(value);
}

export function isTeamSize(value: unknown): value is TeamSize {
  return typeof value === "string" && (TEAM_SIZES as readonly string[]).includes(value);
}

/** Keywords for the selected trades, deduplicated, longest first so phrases win over words. */
export function tradeKeywords(trades: readonly TradeId[]): string[] {
  const selected = trades.length ? trades : TRADE_IDS;
  const words = new Set<string>();
  for (const id of selected) for (const k of TRADES.find((t) => t.id === id)?.keywords ?? []) words.add(k.toLowerCase());
  return [...words].sort((a, b) => b.length - a.length || a.localeCompare(b));
}
