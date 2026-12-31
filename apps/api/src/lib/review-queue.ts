import { and, eq, isNull } from "drizzle-orm";
import { emailDocuments, mailboxMessages, type Db } from "@sinkur/db";
import { analyzeMailbox } from "./mailbox-analysis.js";

export type ReviewPriority = "urgent" | "high" | "normal";
export type ReviewSource = "document" | "mailbox" | "record";
export type ReviewItem = {
  id: string;
  source: ReviewSource;
  priority: ReviewPriority;
  title: string;
  reason: string;
  detail: string | null;
  at: string | null;
  href: string;
};

const emergency = /\b(?:emergency|urgent|asap|immediately|no heat|no hot water|flood(?:ing)?|gas leak|sewage|burst pipe|active leak|fire|smoke|carbon monoxide)\b/i;
const rank: Record<ReviewPriority, number> = { urgent: 0, high: 1, normal: 2 };

export function sortReview(items: ReviewItem[]) {
  return [...items].sort((a, b) => rank[a.priority] - rank[b.priority] || (b.at ?? "").localeCompare(a.at ?? "") || a.id.localeCompare(b.id));
}

export function isEmergencyText(text: string) {
  return emergency.test(text);
}

/** Unreviewed documents and email conversations that need a person before they become CRM records. */
export async function reviewItems(db: Db, tenantId: string, extra: ReviewItem[] = []): Promise<ReviewItem[]> {
  const [documents, messages] = await Promise.all([
    db.select().from(emailDocuments).where(and(eq(emailDocuments.tenantId, tenantId), isNull(emailDocuments.reviewedAt))),
    db.select().from(mailboxMessages).where(eq(mailboxMessages.tenantId, tenantId)),
  ]);
  const items: ReviewItem[] = [...extra];
  for (const d of documents) {
    // Historical invoices are confirmed in the history review; unknown files need classification.
    const text = `${d.subject}\n${d.excerpt}`;
    const priority: ReviewPriority = isEmergencyText(text) ? "urgent" : d.warning || d.kind === "unknown" ? "high" : "normal";
    const reason = d.warning
      ? d.warning
      : d.kind === "unknown"
        ? "Document type not recognized"
        : d.kind === "receipt"
          ? "Confirm receipt amount and vendor"
          : d.kind === "invoice"
            ? "Confirm historical invoice before publishing"
            : "Confirm work order reference and status";
    items.push({
      id: `document:${d.id}`,
      source: "document",
      priority,
      title: d.orderRef ?? d.invoiceRef ?? d.subject,
      reason,
      detail: d.sourceName,
      at: (d.sourceDate ?? d.createdAt)?.toISOString() ?? null,
      href: "/email-workspace",
    });
  }
  const byAccount = new Map<string, typeof messages>();
  // A message that also arrived through another connected inbox is reviewed once, under the first inbox.
  for (const m of messages) if (!m.duplicateOfId) byAccount.set(m.mailboxAddress, [...(byAccount.get(m.mailboxAddress) ?? []), m]);
  for (const [account, list] of byAccount) {
    for (const c of analyzeMailbox(list)) {
      if (c.publishedJobId || c.confidence !== "review") continue;
      const text = `${c.title}\n${c.evidence.map((e) => e.excerpt).join("\n")}`;
      items.push({
        id: `mailbox:${c.key}`,
        source: "mailbox",
        priority: isEmergencyText(text) ? "urgent" : c.status === "needs_review" ? "high" : "normal",
        title: c.orderRef ?? c.title,
        reason: c.warnings[0] ?? "Confirm the customer and status",
        detail: `${c.messageCount} message${c.messageCount === 1 ? "" : "s"} · ${account}`,
        at: c.lastAt,
        href: `/mailbox-analysis?account=${encodeURIComponent(account)}`,
      });
    }
  }
  return sortReview(items);
}
