import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { businessProfiles, estimateVersions, estimates, invoiceLines, invoices, type Db } from "@sinkur/db";
import { proposalCheck, type ProposalPolicy } from "@sinkur/domain";

export async function proposalPolicy(db: Db, tenantId: string): Promise<ProposalPolicy> {
  const [p] = await db.select({ t: businessProfiles.proposalThresholdCents, m: businessProfiles.proposalThresholdMode }).from(businessProfiles).where(eq(businessProfiles.tenantId, tenantId));
  return { thresholdCents: p?.t ?? null, mode: (p?.m as ProposalPolicy["mode"]) ?? "off" };
}

/** Job value = the larger of its latest estimate total and everything invoiced on it (all non-void invoices). */
export async function proposalCheckForJob(db: Db, tenantId: string, jobId: string) {
  const policy = await proposalPolicy(db, tenantId);
  const linked = await db.select({ id: estimates.id, status: estimates.status }).from(estimates).where(and(eq(estimates.tenantId, tenantId), eq(estimates.linkedJobId, jobId)));
  const latest = linked.length ? await db.select({ total: estimateVersions.totalCents }).from(estimateVersions).where(and(eq(estimateVersions.tenantId, tenantId), inArray(estimateVersions.estimateId, linked.map((e) => e.id)))).orderBy(desc(estimateVersions.version)).limit(1) : [];
  const [invoiced] = await db.select({ total: sql<number>`coalesce(sum(${invoiceLines.amountCents}), 0)::int` }).from(invoiceLines)
    .innerJoin(invoices, and(eq(invoices.id, invoiceLines.invoiceId), eq(invoices.tenantId, tenantId)))
    .where(and(eq(invoices.jobId, jobId), ne(invoices.status, "void")));
  return proposalCheck(policy, { estimateCents: latest[0]?.total ?? 0, invoicedCents: invoiced?.total ?? 0, hasApprovedProposal: linked.some((e) => e.status === "approved") });
}
