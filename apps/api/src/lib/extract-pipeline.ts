import { createHash } from "node:crypto";
import { simpleParser } from "mailparser";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { extractedRecords, extractionRules, type Db } from "@sinkur/db";
import { extractRecord, type ExtractedRecord } from "@sinkur/domain";
import { attachmentText, htmlText } from "./doc-text.js";

const FREE = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "comcast.net", "verizon.net"]);
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 400);

export function ownDomainsFor(account: string) {
  const d = account.split("@")[1]?.toLowerCase();
  return d && !FREE.has(d) ? [d] : [];
}

/** Content fingerprint: identical work forwarded or re-sent maps to the same value; a changed scope or attachment does not. */
export function contentFingerprint(r: ExtractedRecord, attachmentHashes: string[], sender: string | null = null) {
  const parts = [r.kind, r.workOrderNumber?.value ?? "", r.property?.value.unitKey ?? "", norm(r.scope?.value), r.invoiceNumber?.value ?? "", String(r.invoiceTotalCents?.value ?? ""), ...[...attachmentHashes].sort()];
  // Without a work order number, invoice number or attachment, identical wording from two different people is two
  // requests, not a duplicate. Include who is asking (the original party survives forwarding).
  if (!r.workOrderNumber && !r.invoiceNumber && !attachmentHashes.length) parts.push("party:" + (r.customer?.value.email ?? r.propertyManager?.value.email ?? sender ?? "").toLowerCase());
  return sha(parts.join("|"));
}

type StoreInput = {
  tenantId: string;
  sourceType: "message" | "document";
  sourceId: string;
  sourceFingerprint: string;
  senderEmail: string | null;
  receivedAt: Date | null;
  record: ExtractedRecord;
  attachmentHashes: string[];
  notes?: string[];
};

/**
 * Stores an extraction as a reviewable record. Never touches jobs, invoices or customers directly; those change only
 * when a person accepts a record. Duplicates (same content) and revisions (same work order, changed content) are linked.
 */
export async function storeExtraction(db: Db, input: StoreInput) {
  const { tenantId, record } = input;
  if (input.notes?.length) record.warnings.push(...input.notes);
  const sender = input.senderEmail?.toLowerCase() ?? null;
  const domain = sender?.split("@")[1] ?? null;
  const rules = sender ? await db.select().from(extractionRules).where(and(eq(extractionRules.tenantId, tenantId), isNull(extractionRules.revokedAt), or(and(eq(extractionRules.matchType, "sender_email"), eq(extractionRules.matchValue, sender)), and(eq(extractionRules.matchType, "sender_domain"), eq(extractionRules.matchValue, domain ?? ""))))) : [];
  const rule = rules.find((r) => r.matchType === "sender_email") ?? rules[0];
  const classification = rule?.action.classification ?? record.classification;
  const fingerprint = contentFingerprint(record, input.attachmentHashes, sender);
  // A sender may use one work order for several units. Keep each review queue entry
  // independent, including when a reviewer has corrected an earlier unit.
  const unitKey = record.property?.value.unitKey ?? null;
  const sameLocation = unitKey ? eq(extractedRecords.unitKey, unitKey) : isNull(extractedRecords.unitKey);
  return db.transaction(async (tx) => {
    let status = "pending_review";
    let duplicateOfId: string | null = null;
    let revisionOfId: string | null = null;
    let revision = 1;
    if (classification !== "business" || rule?.action.ignore) status = "ignored";
    else {
      const [same] = await tx.select({ id: extractedRecords.id, duplicateOfId: extractedRecords.duplicateOfId }).from(extractedRecords)
        .where(and(eq(extractedRecords.tenantId, tenantId), sameLocation, eq(extractedRecords.contentFingerprint, fingerprint), inArray(extractedRecords.status, ["pending_review", "accepted", "duplicate", "superseded"])))
        .orderBy(extractedRecords.createdAt).limit(1);
      if (same) { status = "duplicate"; duplicateOfId = same.duplicateOfId ?? same.id; }
      else if (record.workOrderNumber) {
        const [latest] = await tx.select().from(extractedRecords)
          .where(and(eq(extractedRecords.tenantId, tenantId), sameLocation, eq(extractedRecords.workOrderNumber, record.workOrderNumber.value), inArray(extractedRecords.status, ["pending_review", "accepted", "superseded"])))
          .orderBy(desc(extractedRecords.revision), desc(extractedRecords.createdAt)).limit(1);
        if (latest && (record.kind === "work_order" || record.kind === latest.kind)) {
          revisionOfId = latest.id;
          revision = latest.revision + 1;
          record.warnings.unshift(`Revised work order (revision ${revision}). Compare with the earlier version before accepting.`);
        }
      }
    }
    const [row] = await tx.insert(extractedRecords).values({
      tenantId, sourceType: input.sourceType, sourceId: input.sourceId, sourceFingerprint: input.sourceFingerprint, contentFingerprint: fingerprint,
      senderEmail: sender, classification, kind: record.kind, data: record as unknown as Record<string, unknown>,
      workOrderNumber: record.workOrderNumber?.value ?? null, buildingKey: record.property?.value.buildingKey ?? null, unitKey,
      priority: record.priority.value, score: record.score, status, duplicateOfId, revisionOfId, revision, receivedAt: input.receivedAt,
      customerId: rule?.action.customerId ?? null,
    }).onConflictDoNothing({ target: [extractedRecords.tenantId, extractedRecords.sourceFingerprint] }).returning();
    // Replaying an already processed source must never displace a pending review.
    if (row && revisionOfId) {
      await tx.update(extractedRecords).set({ status: "superseded", updatedAt: new Date() })
        .where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.id, revisionOfId), sameLocation, eq(extractedRecords.status, "pending_review")));
    }
    return row ?? null;
  });
}

/** Extracts a raw email (body plus readable attachments) and stores the result. */
export async function extractFromRaw(db: Db, input: { tenantId: string; sourceId: string; account: string; raw: Buffer }) {
  const mail = await simpleParser(input.raw, { skipImageLinks: true, skipHtmlToText: false });
  const attachments = await Promise.all(mail.attachments.slice(0, 12).map((a) => attachmentText(a.filename ?? "attachment", a.contentType ?? "", a.content)));
  const from = mail.from?.value[0];
  const record = extractRecord({
    subject: mail.subject ?? "",
    from: from ? { name: from.name || null, email: from.address ?? null } : null,
    to: (Array.isArray(mail.to) ? mail.to : mail.to ? [mail.to] : []).flatMap((t) => t.value).map((v) => ({ email: v.address ?? "", name: v.name })),
    sentAt: mail.date && Number.isFinite(mail.date.getTime()) ? mail.date : null,
    body: mail.text || (mail.html ? htmlText(mail.html) : ""),
    attachments,
    ownDomains: ownDomainsFor(input.account),
  });
  const messageId = mail.messageId?.replace(/^<|>$/g, "").toLowerCase();
  return storeExtraction(db, {
    tenantId: input.tenantId, sourceType: "message", sourceId: input.sourceId,
    sourceFingerprint: messageId ? `msg:${messageId}` : `sha:${sha(input.raw)}`,
    senderEmail: from?.address ?? null, receivedAt: mail.date && Number.isFinite(mail.date.getTime()) ? mail.date : null, record,
    attachmentHashes: mail.attachments.map((a) => sha(a.content)),
    notes: attachments.map((a) => a.note).filter((n): n is string => Boolean(n)),
  });
}
