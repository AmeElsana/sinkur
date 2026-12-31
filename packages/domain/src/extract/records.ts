import { parseAddress, type ParsedAddress } from "./address.js";
import { TRADES, type TradeId } from "../business/trades.js";

export type Confidence = "high" | "medium" | "low";
export type Field<T> = { value: T; confidence: Confidence; evidence: string };
export type Party = { name: string | null; company: string | null; email: string | null; phone: string | null };
export type RecordKind = "work_order" | "service_request" | "estimate" | "proposal" | "invoice" | "receipt" | "payment" | "scheduling" | "update" | "other";
export type Classification = "business" | "personal" | "marketing";
export type Priority = "emergency" | "high" | "normal";
export type StatusClaim = "requested" | "scheduled" | "in_progress" | "completed" | "canceled";

export type ExtractInput = {
  subject: string;
  from: { name?: string | null; email?: string | null } | null;
  to?: { email: string; name?: string }[];
  sentAt?: Date | null;
  body: string;
  attachments?: { name: string; text: string | null }[];
  /** The tenant's own mailbox domain(s), to tell customers from staff. */
  ownDomains?: string[];
};

export type ExtractedRecord = {
  classification: Classification;
  kind: RecordKind;
  forwarded: boolean;
  workOrderNumber?: Field<string>;
  originalWorkOrderDate?: Field<string>;
  requestedCompletionDate?: Field<string>;
  authorizationLimitCents?: Field<number>;
  invoiceNumber?: Field<string>;
  invoiceTotalCents?: Field<number>;
  amountDueCents?: Field<number>;
  estimateTotalCents?: Field<number>;
  paymentAmountCents?: Field<number>;
  paymentReference?: Field<string>;
  scope?: Field<string>;
  priority: Field<Priority>;
  property?: Field<ParsedAddress>;
  tenant?: Field<Party>;
  propertyManager?: Field<Party>;
  customer?: Field<Party>;
  vendor?: Field<string>;
  schedulingRequest?: Field<string>;
  statusClaim?: Field<StatusClaim>;
  trades: TradeId[];
  warnings: string[];
  /** 0–100, used to order review; never used to skip review of money or status. */
  score: number;
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y: number, m: number, d: number) => {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1980 && y <= 2100 ? dt.toISOString().slice(0, 10) : null;
};
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(s);
  if (m) return iso(+m[3]!, +m[1]!, +m[2]!);
  m = /^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(s);
  if (m) {
    const month = MONTHS[m[1]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    if (month) return iso(+m[3]!, month, +m[2]!);
  }
  m = /^(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})\b/i.exec(s);
  if (m && MONTHS[m[2]!.slice(0, 3).toLowerCase()]) return iso(+m[3]!, MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, +m[1]!);
  return null;
}
const DATE_TOKEN = String.raw`((?:\d{4}-\d{1,2}-\d{1,2})|(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})|(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\s+[a-z]{3,9}\.?,?\s+\d{4})`;

export function parseMoney(raw: string): number | null {
  const m = /(?:USD\s*)?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/.exec(raw);
  if (!m) return null;
  const cents = Number(m[1]!.replace(/,/g, "")) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= 2_147_483_647 ? cents : null;
}
const MONEY = String.raw`((?:USD\s*)?\$\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*\.\d{2}(?:\s*USD)?)`;

const snippet = (text: string, index: number, len = 120) => text.slice(Math.max(0, index - 10), index + len).replace(/\s+/g, " ").trim();

/** Label → value on the same line ("Label: value", "Label - value", "Label    value" in tables). */
function labeled(text: string, labels: string, value = "(.+)") {
  const re = new RegExp(`^[ \\t>*|-]*(?:${labels})\\s*(?:[:#=]|-\\s|\\s{2,}|\\t)\\s*${value}`, "im");
  const m = re.exec(text);
  return m ? { value: m[1]!.trim(), index: m.index, evidence: snippet(text, m.index) } : null;
}

// Authorization limits: never an invoice amount.
const AUTH_LABELS = String.raw`n\.?t\.?e\.?|not[- ]to[- ]exceed(?:\s+amount)?|authori[sz]ation(?:\s+limit|\s+amount)?|authori[sz]ed\s+(?:up\s+to|amount|limit)|approved\s+(?:up\s+to|amount|limit)|approval\s+limit|max(?:imum)?\s+authori[sz]ed|spending\s+limit|do\s+not\s+exceed`;
const ORIGINAL_DATE_LABELS = String.raw`work\s*order\s*date|w\.?o\.?\s*date|date\s+(?:issued|created|entered|opened|reported|received|submitted)|(?:issue|created|entered|opened|reported|submitted|order|request)\s+date|date\s+of\s+(?:request|order)`;
const DEADLINE_LABELS = String.raw`due\s+date|due\s+by|complete\s+by|completion\s+(?:date|deadline)|requested\s+completion(?:\s+date)?|needed\s+by|need(?:s|ed)?\s+(?:done|completed)\s+by|deadline|target\s+(?:date|completion)|scheduled\s+completion|finish\s+by|required\s+by`;
const WO_LABELS = String.raw`work\s*order(?:\s*(?:number|no\.?|num|id|#))?|w\.?o\.?(?:\s*(?:number|no\.?|#))?|service\s+request(?:\s*(?:number|no\.?|#))?|ticket(?:\s*(?:number|no\.?|#))?|job\s*(?:number|no\.?|#)|maintenance\s+request(?:\s*(?:number|no\.?|#))?|request\s*(?:number|no\.?|#)`;

const EMERGENCY = /\b(?:emergency|no heat|no hot water|no water|no power|no a\/?c|flood(?:ing|ed)?|gas (?:leak|smell)|smell(?:s)? (?:of )?gas|sewage|sewer back ?up|burst (?:pipe|line)|active leak|water (?:pouring|gushing)|ceiling (?:collapse|falling)|carbon monoxide|co alarm|fire|smoke damage|electrical (?:fire|burning)|sparking|locked out)\b/i;
const HIGH = /\b(?:urgent|asap|as soon as possible|high priority|priority:\s*high|rush|today if possible|immediately)\b/i;
const MARKETING = /\b(?:unsubscribe|view (?:this email )?in (?:your )?browser|newsletter|webinar|promo(?:tion|tional)?|% off|special offer|limited time|manage (?:your )?(?:email )?preferences)\b/i;
const PERSONAL = /\b(?:happy birthday|birthday party|family dinner|thanksgiving dinner|love you|miss you|vacation photos|kids|grandma|grandpa|mom|dad|wedding|baby shower|church|soccer practice|book club|fantasy football|recipe)\b/i;
const BUSINESS = /\b(?:work\s*order|w\.?o\.?\s*#|invoice|estimate|proposal|quote|bid|repair|replace|install|tenant|resident|unit\s+\w+|property|maintenance|service (?:call|request)|schedule|technician|contractor|permit|inspection|payment|remit|balance due|scope of work|punch list|turnover|make[- ]ready)\b/i;
const COMPLETED = /\b(?:work (?:has been|was|is) (?:completed|finished|done)|job (?:has been |was |is )?(?:completed|finished|done)|(?:we|i) (?:have )?(?:completed|finished) (?:the|this|all)|repairs? (?:have been|has been|were|was) (?:completed|made|finished)|completed on \d|status:\s*(?:completed|complete|closed|finished)\b)/i;
const REQUEST_COMPLETION = /\b(?:please (?:complete|finish)|to be completed|needs? to be (?:completed|finished|done)|complete by|must be completed|should be completed|(?:needed|need(?:s)?) (?:done|completed) by|requested completion)\b/i;
const SCHEDULED = /\b(?:scheduled (?:for|on)|appointment (?:is )?(?:set|confirmed|booked)|confirmed for|we will be there|tech(?:nician)? will arrive)\b/i;
const CANCELED = /\b(?:cancel(?:l)?ed|please cancel|no longer needed|disregard (?:this|the) (?:work order|request))\b/i;
const IN_PROGRESS = /\b(?:in progress|started (?:the )?work|work (?:has )?(?:begun|started)|parts? (?:on order|ordered)|waiting on parts|return(?:ing)? (?:trip|visit))\b/i;
const SCHEDULING = /\b(?:(?:can|could) you (?:come|schedule|stop by|be there)|when (?:can|could|are) you (?:come|available|free)|what (?:day|time)s? (?:work|are you available)|available (?:on|between|after|before|any ?time)|please schedule|schedule (?:a|the) (?:visit|appointment|time)|tenant is (?:home|available)|access (?:is )?(?:available|between))\b/i;
const PAYMENT_CLEAR = /\b(?:payment (?:has been |was )?(?:received|sent|made|processed|issued)|(?:we|i) (?:have )?(?:sent|made|mailed|issued|processed) (?:the |a |your )?payment|paid in full|remittance advice|payment confirmation|check (?:number|no\.?|#)\s*\d+ (?:has been|was) (?:mailed|sent|issued)|ach (?:payment|transfer) (?:of|for|has been|was))\b/i;
const PAYMENT_DOUBT = /\b(?:did you (?:get|receive)|have you (?:received|gotten)|has (?:the )?payment|not (?:yet )?(?:received|paid|been paid)|haven'?t (?:received|paid|been paid)|awaiting payment|waiting (?:on|for) payment|will (?:pay|send|mail|process)|going to pay|plan to pay|once (?:we|payment)|upon (?:receipt|completion)|past due|overdue|outstanding|reminder)\b/i;
const FORWARD = /^(?:-{2,}\s*(?:forwarded message|original message)\s*-{2,}|begin forwarded message:|from:\s.+\r?\n(?:sent|date):\s.+\r?\n(?:to):\s)/im;

function party(text: string, labels: string): Field<Party> | undefined {
  const name = labeled(text, labels, "([^\\r\\n]{2,120})");
  if (!name) return undefined;
  const block = text.slice(name.index, name.index + 400);
  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(name.value)?.[0] ?? /^(?:[^\n]*\n){0,3}?[^\n]*?(?:e-?mail)\s*[:#]?\s*([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/im.exec(block)?.[1] ?? null;
  const phone = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.exec(name.value)?.[0] ?? /^(?:[^\n]*\n){0,3}?[^\n]*?(?:phone|tel|cell|mobile)\s*[:#]?\s*((?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/im.exec(block)?.[1] ?? null;
  const cleanName = name.value.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, "").replace(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/, "").replace(/\b(?:phone|tel|cell|mobile|e-?mail)\s*[:#]?\s*$/i, "").replace(/[,|/–-]+\s*$/, "").replace(/\s{2,}/g, " ").trim();
  const [n, company] = cleanName.split(/\s+(?:at|of|@|-|–|\|)\s+|\s*,\s*/, 2);
  return { value: { name: n || null, company: company?.trim() || null, email: email?.toLowerCase() ?? null, phone }, confidence: "high", evidence: name.evidence };
}

function firstLabeledMoney(text: string, labels: string, exclude?: RegExp): { cents: number; evidence: string } | null {
  const re = new RegExp(`^[ \\t>*|-]*(?:${labels})\\s*(?:[:=]|\\s{2,}|\\t|-\\s)?\\s*${MONEY}`, "gim");
  for (const m of text.matchAll(re)) {
    const line = text.slice(m.index!, text.indexOf("\n", m.index!) >>> 0 || undefined);
    if (exclude?.test(line)) continue;
    const cents = parseMoney(m[1]!);
    if (cents !== null) return { cents, evidence: snippet(text, m.index!) };
  }
  return null;
}

/**
 * Deterministic extraction of one email (with its readable attachments) into a candidate record.
 * Rules the extractor enforces:
 * - An authorization limit (NTE, approved up to…) is never an invoice, estimate or payment amount.
 * - Requested work is never treated as completed work; only explicit completion statements count.
 * - Payment is recorded only from an unambiguous statement with an amount; questions, reminders and promises do not count.
 * - A completion deadline is never used as the original work order date.
 */
export function extractRecord(input: ExtractInput): ExtractedRecord {
  const attachmentText = (input.attachments ?? []).filter((a) => a.text).map((a) => `\n\n[Attachment: ${a.name}]\n${a.text}`).join("");
  const body = input.body.slice(0, 60_000);
  const text = `${input.subject}\n${body}${attachmentText}`.slice(0, 120_000);
  const warnings: string[] = [];
  const forwarded = FORWARD.test(body) || /^\s*(?:fw|fwd)\s*:/i.test(input.subject);

  // Classification: personal and marketing mail is filtered unless it also carries clear business signals.
  const businessSignals = BUSINESS.test(text) || /\b(?:wo|w\/o)[\s#:-]*\d{3,}/i.test(text) || COMPLETED.test(body) || Boolean(parseAddress(text));
  const classification: Classification = MARKETING.test(text) && !/\b(?:work\s*order|invoice\s*(?:#|no|number)|w\.?o\.?\s*#)\b/i.test(text) ? "marketing"
    : PERSONAL.test(text) && !businessSignals ? "personal"
    : !businessSignals && !(input.attachments ?? []).length ? "personal" : "business";

  const record: ExtractedRecord = { classification, kind: "other", forwarded, priority: { value: "normal", confidence: "low", evidence: "" }, trades: [], warnings, score: 0 };
  if (classification !== "business") { record.score = 0; return record; }

  // Identifiers.
  const wo = labeled(text, WO_LABELS, "([A-Z0-9][A-Z0-9-]{1,39})\\b") ?? (() => {
    const m = /\b(?:WO|W\/O)[\s#:-]*(\d{3,}[A-Z0-9-]*)\b/i.exec(text) ?? /\b(?:work\s*order|wo)\s*#\s*([A-Z0-9][A-Z0-9-]{1,39})\b/i.exec(text);
    return m ? { value: m[1]!, index: m.index, evidence: snippet(text, m.index) } : null;
  })();
  if (wo && /\d/.test(wo.value)) record.workOrderNumber = { value: wo.value.toUpperCase(), confidence: labeled(text, WO_LABELS, "([A-Z0-9][A-Z0-9-]{1,39})\\b") ? "high" : "medium", evidence: wo.evidence };
  const invNo = labeled(text, String.raw`invoice\s*(?:number|no\.?|num|#)|inv\.?\s*(?:#|no\.?)`, "([A-Z0-9][A-Z0-9-]{1,39})\\b") ?? labeled(text, "invoice", "#?\\s*([A-Z0-9]*\\d[A-Z0-9-]{0,38})\\b");
  if (invNo) record.invoiceNumber = { value: invNo.value.toUpperCase(), confidence: "high", evidence: invNo.evidence };

  // Document kind.
  const subj = input.subject;
  const isInvoice = /\binvoice\b/i.test(subj) || Boolean(invNo) || /^\s*invoice\s*$/im.test(text) || /\b(?:amount due|balance due|invoice total)\b/i.test(text);
  const isReceipt = /\breceipt\b/i.test(subj) || /^\s*(?:sales )?receipt\s*$/im.test(text);
  const isEstimate = /\b(?:estimate|quote|quotation)\b/i.test(subj) || /^\s*(?:estimate|quote)\s*$/im.test(text);
  const isProposal = /\b(?:proposal|bid)\b/i.test(subj) || /^\s*(?:proposal|bid)\s*$/im.test(text) || /\bscope of work\b/i.test(text) && /\b(?:proposed|proposal|price|total)\b/i.test(text) && !isInvoice;
  const isWorkOrder = Boolean(record.workOrderNumber) || /\bwork\s*order\b/i.test(text);
  const paymentClear = PAYMENT_CLEAR.test(text);
  // A question in the same sentence as the payment statement ("Has payment been sent?") makes it ambiguous.
  const paymentSentence = (() => { const m = PAYMENT_CLEAR.exec(body); return m ? body.slice(Math.max(0, body.lastIndexOf(".", m.index) + 1), body.indexOf("\n", m.index) >>> 0 || undefined) : ""; })();
  const paymentDoubt = PAYMENT_DOUBT.test(body) || /\?/.test(paymentSentence.split(/[.!]/)[0] ?? "");

  // Money. Authorization limits first, so their lines are excluded from every other amount.
  const auth = firstLabeledMoney(text, AUTH_LABELS) ?? (() => {
    const m = new RegExp(`\\b(?:${AUTH_LABELS})\\b[^\\n$]{0,30}${MONEY}`, "i").exec(text);
    const cents = m ? parseMoney(m[1]!) : null;
    return m && cents !== null ? { cents, evidence: snippet(text, m.index) } : null;
  })();
  if (auth) record.authorizationLimitCents = { value: auth.cents, confidence: "high", evidence: auth.evidence };
  const notAuth = new RegExp(`\\b(?:${AUTH_LABELS})\\b`, "i");
  if (isInvoice) {
    const total = firstLabeledMoney(text, String.raw`invoice\s+total|total\s+(?:amount|due|invoice)|grand\s+total|total`, notAuth);
    const due = firstLabeledMoney(text, String.raw`amount\s+due|balance\s+due|total\s+due|please\s+pay|amount\s+owed`, notAuth);
    if (total) record.invoiceTotalCents = { value: total.cents, confidence: "high", evidence: total.evidence };
    if (due) record.amountDueCents = { value: due.cents, confidence: "high", evidence: due.evidence };
    if (!record.invoiceNumber) warnings.push("Invoice number not found.");
    if (!total && !due) warnings.push("Invoice amount not found.");
    if (auth && !total && !due) warnings.push("Only an authorization limit was found; it is not an invoice amount.");
  } else if (isEstimate || isProposal) {
    const total = firstLabeledMoney(text, String.raw`(?:estimate|quote|proposal|bid|proposed)\s+(?:total|price|amount)|total\s+(?:price|cost|estimate)|grand\s+total|total|price`, notAuth);
    if (total) record.estimateTotalCents = { value: total.cents, confidence: "medium", evidence: total.evidence };
  }
  if (paymentClear && !paymentDoubt) {
    const m = new RegExp(`${PAYMENT_CLEAR.source}[^\\n]{0,80}?${MONEY}|${MONEY}[^\\n]{0,60}?${PAYMENT_CLEAR.source}`, "i").exec(text);
    const amountRaw = m ? (m[1] ?? m[2]) : undefined;
    const cents = amountRaw ? parseMoney(amountRaw) : null;
    if (m && cents !== null && !notAuth.test(m[0])) {
      record.paymentAmountCents = { value: cents, confidence: "medium", evidence: snippet(text, m.index) };
      const ref = /\b(?:check|cheque|ck)\s*(?:number|no\.?|#)\s*(\d{3,})|\b(?:confirmation|reference|ref|transaction)\s*(?:number|no\.?|#|id)?\s*[:#]\s*([A-Z0-9-]{4,})/i.exec(text);
      if (ref) record.paymentReference = { value: (ref[1] ?? ref[2])!, confidence: "medium", evidence: snippet(text, ref.index) };
    } else warnings.push("Payment mentioned without a clear amount. Not recorded as paid.");
  } else if (/\b(?:payment|paid|remit)\b/i.test(body) && !isInvoice) {
    warnings.push("Payment mentioned but not confirmed. Not recorded as paid.");
  }

  // Dates: original work order date and requested completion are separate and never substituted.
  const original = labeled(text, ORIGINAL_DATE_LABELS, DATE_TOKEN);
  const deadline = labeled(text, DEADLINE_LABELS, DATE_TOKEN) ?? (() => {
    const m = new RegExp(`\\b(?:${DEADLINE_LABELS}|by)\\s+${DATE_TOKEN}`, "i").exec(body);
    return m && /\b(?:complete|finish|done|need|due|deadline)/i.test(body.slice(Math.max(0, m.index - 40), m.index + 20)) ? { value: m[1]!, index: m.index, evidence: snippet(body, m.index) } : null;
  })();
  const originalIso = original ? parseDate(original.value) : null;
  const deadlineIso = deadline ? parseDate(deadline.value) : null;
  if (originalIso) record.originalWorkOrderDate = { value: originalIso, confidence: "high", evidence: original!.evidence };
  else if (isWorkOrder && input.sentAt && !forwarded) record.originalWorkOrderDate = { value: input.sentAt.toISOString().slice(0, 10), confidence: "low", evidence: "Date the email was received (no work order date in the message)." };
  else if (isWorkOrder) warnings.push("Original work order date not found.");
  if (deadlineIso) record.requestedCompletionDate = { value: deadlineIso, confidence: deadline!.evidence.toLowerCase().includes(":") ? "high" : "medium", evidence: deadline!.evidence };

  // Property, unit and people.
  const tenantField = party(text, String.raw`tenant(?:\s+name)?|resident(?:\s+name)?|occupant|contact\s+on\s+site|on[- ]site\s+contact`);
  const pmField = party(text, String.raw`property\s+manager|p\.?m\.?|manager|community\s+manager|requested\s+by|submitted\s+by|issued\s+by`);
  const customerField = party(text, String.raw`customer(?:\s+name)?|client(?:\s+name)?|bill\s+to|owner(?:\s+name)?|homeowner`);
  const addrLabel = labeled(text, String.raw`property(?:\s+address)?|service\s+address|job\s+(?:site|address)|location|site(?:\s+address)?|address|unit\s+address`, "([^\\r\\n]{6,200}(?:\\r?\\n[^\\r\\n]{2,80}){0,2})");
  const address = (addrLabel && parseAddress(addrLabel.value)) ?? parseAddress(text);
  if (address) {
    record.property = { value: address, confidence: addrLabel && parseAddress(addrLabel.value) ? "high" : "medium", evidence: addrLabel?.evidence ?? snippet(text, Math.max(0, text.toUpperCase().indexOf(address.line1.split(" ")[0]!))) };
    if (!address.unit && /\b(?:apt|apartment|unit|suite)\b/i.test(text)) {
      const u = /\b(?:apt\.?|apartment|unit|suite)\s*#?\s*([A-Z0-9][A-Z0-9-]{0,7})\b/i.exec(text);
      if (u) { address.unit = u[1]!.toUpperCase(); address.unitKey = `${address.buildingKey}|${address.unit}`; record.property.confidence = "medium"; }
    }
  }
  if (tenantField) record.tenant = tenantField;
  if (pmField) record.propertyManager = pmField;
  if (customerField) record.customer = customerField;
  const from = input.from;
  const fromDomain = from?.email?.split("@")[1]?.toLowerCase();
  const external = from?.email && !(input.ownDomains ?? []).includes(fromDomain ?? "");
  if (!record.customer && !record.propertyManager && external && !forwarded) {
    record.customer = { value: { name: from!.name || null, company: null, email: from!.email!.toLowerCase(), phone: null }, confidence: "low", evidence: `Sender: ${from!.name ?? ""} <${from!.email}>` };
  }
  const vendor = labeled(text, String.raw`vendor|contractor|assigned\s+to|supplier`, "([^\\r\\n]{2,120})");
  if (vendor) record.vendor = { value: vendor.value, confidence: "high", evidence: vendor.evidence };

  // Scope of work.
  const scope = labeled(text, String.raw`scope(?:\s+of\s+work)?|description(?:\s+of\s+(?:work|problem|issue))?|problem(?:\s+description)?|issue|work\s+(?:requested|description|to\s+be\s+performed)|details|request(?:ed)?\s+(?:work|service)|instructions`, "([^\\r\\n]{4,600})");
  if (scope) record.scope = { value: scope.value, confidence: "high", evidence: scope.evidence };
  else {
    // Fallback: the first paragraph that describes work, without "Label: value" lines.
    const para = body.split(/\r?\n\s*\r?\n/).map((p) => p.split(/\r?\n/).filter((l) => !/^\s*[A-Za-z][\w #/.-]{0,30}:\s*\S/.test(l)).join(" ").replace(/\s+/g, " ").trim()).find((p) => p.length > 20 && /\b(?:repair|replace|install|fix|leak|paint|clog|broken|not working|inspect|clean|remove|service)\b/i.test(p));
    if (para) record.scope = { value: para.slice(0, 600), confidence: "medium", evidence: para.slice(0, 120) };
  }

  // Priority.
  const emergency = EMERGENCY.exec(text);
  const high = HIGH.exec(text);
  const priorityLabel = labeled(text, "priority", "(emergency|urgent|high|normal|low|routine|standard)");
  if (emergency || /emergency/i.test(priorityLabel?.value ?? "")) record.priority = { value: "emergency", confidence: priorityLabel ? "high" : "medium", evidence: priorityLabel?.evidence ?? snippet(text, emergency!.index) };
  else if (high || /urgent|high/i.test(priorityLabel?.value ?? "")) record.priority = { value: "high", confidence: priorityLabel ? "high" : "medium", evidence: priorityLabel?.evidence ?? snippet(text, high!.index) };

  // Status claims: completion only from explicit statements, never from requests to complete.
  const completed = COMPLETED.exec(body);
  const requestedCompletion = REQUEST_COMPLETION.test(body);
  if (CANCELED.test(body)) record.statusClaim = { value: "canceled", confidence: "medium", evidence: snippet(body, CANCELED.exec(body)!.index) };
  else if (completed && !(requestedCompletion && !/\b(?:has been|was|were|have been|we (?:have )?(?:completed|finished))\b/i.test(completed[0]))) record.statusClaim = { value: "completed", confidence: "medium", evidence: snippet(body, completed.index) };
  else if (SCHEDULED.test(body)) record.statusClaim = { value: "scheduled", confidence: "medium", evidence: snippet(body, SCHEDULED.exec(body)!.index) };
  else if (IN_PROGRESS.test(body)) record.statusClaim = { value: "in_progress", confidence: "low", evidence: snippet(body, IN_PROGRESS.exec(body)!.index) };
  else if (isWorkOrder || requestedCompletion || /\b(?:please|need|request|could you|can you)\b/i.test(body)) record.statusClaim = { value: "requested", confidence: "medium", evidence: "Work is requested; not marked complete." };
  const sched = SCHEDULING.exec(body);
  if (sched) record.schedulingRequest = { value: body.slice(sched.index, sched.index + 200).split(/\r?\n/)[0]!.trim(), confidence: "medium", evidence: snippet(body, sched.index) };

  // Kind.
  record.kind = isInvoice ? "invoice" : isReceipt ? "receipt" : record.paymentAmountCents ? "payment" : isProposal ? "proposal" : isEstimate ? "estimate"
    : isWorkOrder ? "work_order" : record.schedulingRequest && !record.scope ? "scheduling"
    : record.statusClaim && record.statusClaim.value !== "requested" ? "update"
    : record.scope || record.property ? "service_request" : "other";

  // Trades.
  const lower = text.toLowerCase();
  record.trades = TRADES.filter((t) => t.keywords.some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower))).map((t) => t.id).slice(0, 5);

  if (record.kind === "work_order" && !record.workOrderNumber) warnings.push("Work order number not found.");
  if ((record.kind === "work_order" || record.kind === "service_request") && !record.property) warnings.push("Service address not found.");
  if (record.property && !record.property.value.unit && /\b(?:apartments?|units?|building|complex|condo)\b/i.test(text)) warnings.push("Building found but no unit number. Confirm which unit.");

  // Score for review ordering.
  const conf = { high: 3, medium: 2, low: 1 } as const;
  const keys = ["workOrderNumber", "originalWorkOrderDate", "property", "scope", "customer", "propertyManager", "invoiceNumber", "invoiceTotalCents"] as const;
  const present = keys.map((k) => record[k] as Field<unknown> | undefined).filter(Boolean) as Field<unknown>[];
  record.score = Math.max(0, Math.min(100, Math.round((present.reduce((s, f) => s + conf[f.confidence], 0) / (keys.length * 3)) * 100 * 1.6) - warnings.length * 10));
  return record;
}
