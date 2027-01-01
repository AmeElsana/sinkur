import type { FastifyInstance } from "fastify";
import type { Db } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordReviewItems, reviewItems, type ReviewItem } from "../../lib/review-queue.js";

type Params = { tenantId: string };
export type ReviewSourceProvider = (db: Db, tenantId: string) => Promise<ReviewItem[]>;
const providers: ReviewSourceProvider[] = [];

/** Later phases register additional review sources (extracted records, conflicts) here. */
export function addReviewSource(provider: ReviewSourceProvider) {
  providers.push(provider);
}

async function collect(db: Db, tenantId: string) {
  const records = await recordReviewItems(db, tenantId);
  const extra = (await Promise.all(providers.map((p) => p(db, tenantId)))).flat();
  return reviewItems(db, tenantId, [...records.items, ...extra], records.sourceIds);
}

export async function registerReview(app: FastifyInstance, db: Db) {
  const root = "/v1/tenants/:tenantId/review";
  app.get<{ Params: Params }>(root, async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const items = await collect(db, req.params.tenantId);
    return { items, count: items.length };
  });
  app.get<{ Params: Params }>(root + "/summary", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const items = await collect(db, req.params.tenantId);
    return {
      count: items.length,
      urgent: items.filter((i) => i.priority === "urgent").length,
      high: items.filter((i) => i.priority === "high").length,
    };
  });
}
