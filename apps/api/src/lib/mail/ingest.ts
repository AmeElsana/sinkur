import { and, asc, eq, ne, sql } from "drizzle-orm";
import { emailDocuments, mailboxMessages, type Db } from "@sinkur/db";
import { parseMailboxMessage } from "../mailbox-analysis.js";
import { digestFile } from "../email-digest.js";
import { extractFromRaw } from "../extract-pipeline.js";

export type IngestResult = { added: number; duplicate: boolean; crossAccountDuplicate: boolean; documentsWarning: boolean };

/**
 * Stores one raw message for an account. The same Message-ID arriving through a second inbox is kept for that
 * account's history but marked `duplicate_of_id`, so analysis and review count it once.
 */
export async function ingestRawMessage(db: Db, input: { tenantId: string; account: string; accountId: string | null; folder: string; raw: Buffer }): Promise<IngestResult> {
  const parsed = await parseMailboxMessage(input.account, input.folder, input.raw);
  const rows = await db.transaction(async (tx) => {
    if (parsed.messageId) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.tenantId + ":" + parsed.messageId}))`);
    const [original] = parsed.messageId
      ? await tx.select({ id: mailboxMessages.id }).from(mailboxMessages)
          .where(and(eq(mailboxMessages.tenantId, input.tenantId), eq(mailboxMessages.messageId, parsed.messageId), ne(mailboxMessages.mailboxAddress, parsed.mailboxAddress), sql`${mailboxMessages.duplicateOfId} is null`))
          .orderBy(asc(mailboxMessages.importedAt)).limit(1)
      : [];
    const inserted = await tx.insert(mailboxMessages).values({ ...parsed, tenantId: input.tenantId, accountId: input.accountId, duplicateOfId: original?.id ?? null })
      .onConflictDoNothing({ target: [mailboxMessages.tenantId, mailboxMessages.mailboxAddress, mailboxMessages.mailKey] }).returning({ id: mailboxMessages.id });
    return { inserted, original };
  });
  if (!rows.inserted.length) return { added: 0, duplicate: true, crossAccountDuplicate: false, documentsWarning: false };
  // Deterministic extraction into a reviewable record. A copy from another inbox shares the original's record.
  if (!rows.original) {
    try { await extractFromRaw(db, { tenantId: input.tenantId, sourceId: rows.inserted[0]!.id, account: input.account, raw: input.raw }); }
    catch { /* extraction never blocks storing the message; it can be re-run */ }
  }
  // Explicit invoices, receipts and work orders (and readable attachments) are also staged as documents. Document
  // fingerprints are unique per tenant, so a copy from another inbox does not create a second document.
  if (!rows.original && (/\b(?:invoice|receipt|work order|estimate|proposal)\b/i.test(parsed.subject) || parsed.attachmentNames.some((a) => /\.(?:pdf|txt|csv|docx|eml)$/i.test(a)))) {
    try {
      const docs = (await digestFile("mailbox-message.eml", input.raw)).filter((d) => d.kind === "invoice" || d.kind === "receipt" || (d.kind === "work_order" && d.orderRef));
      if (docs.length) await db.insert(emailDocuments).values(docs.map((d) => ({ ...d, tenantId: input.tenantId }))).onConflictDoNothing({ target: [emailDocuments.tenantId, emailDocuments.fingerprint] });
    } catch {
      return { added: 1, duplicate: false, crossAccountDuplicate: false, documentsWarning: true };
    }
  }
  return { added: 1, duplicate: false, crossAccountDuplicate: Boolean(rows.original), documentsWarning: false };
}
