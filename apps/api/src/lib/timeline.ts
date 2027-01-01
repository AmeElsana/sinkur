import type { Db } from "@sinkur/db";
import { timelineEvents } from "@sinkur/db";

export async function recordTimeline(
  db: Pick<Db, "insert">,
  input: {
    tenantId: string;
    aggregateType: "customer" | "job" | "tenant" | "property" | "invoice" | "mail_account" | "record";
    aggregateId: string;
    eventType: string;
    actorSubject: string;
    payload?: Record<string, unknown>;
  },
) {
  await db.insert(timelineEvents).values({
    tenantId: input.tenantId,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    eventType: input.eventType,
    actorSubject: input.actorSubject,
    payload: input.payload ?? {},
  });
}
