import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { idempotencyKeys } from "@sinkur/db";
import type { FastifyReply, FastifyRequest } from "fastify";

export function hashBody(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body ?? {})).digest("hex");
}

export async function withIdempotency<T extends object>(
  db: Pick<Db, "select" | "insert">,
  request: FastifyRequest,
  reply: FastifyReply,
  tenantId: string,
  required: boolean,
  body: unknown,
  handler: () => Promise<{ status: number; body: T }>,
): Promise<T | undefined> {
  const key = request.headers["idempotency-key"] as string | undefined;
  if (!key) {
    if (required) {
      reply.status(400).send({ error: "missing_idempotency_key" });
      return undefined;
    }
    const result = await handler();
    reply.status(result.status);
    return result.body;
  }

  const requestHash = hashBody(body);
  const [existing] = await db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.tenantId, tenantId),
        eq(idempotencyKeys.idempotencyKey, key),
      ),
    )
    .limit(1);

  if (existing) {
    if (existing.requestHash !== requestHash) {
      reply.status(409).send({ error: "idempotency_conflict" });
      return undefined;
    }
    reply.status(Number(existing.statusCode));
    return existing.responseBody as T;
  }

  const result = await handler();
  await db.insert(idempotencyKeys).values({
    tenantId,
    idempotencyKey: key,
    requestHash,
    responseBody: result.body,
    statusCode: String(result.status),
  });
  reply.status(result.status);
  return result.body;
}
