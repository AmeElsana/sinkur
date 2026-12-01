import type { FastifyInstance } from "fastify";
import { pingDb, type Db } from "@sinkur/db";

export async function registerHealthRoutes(app: FastifyInstance, db: Db) {
  app.get("/health", async () => {
    const connected = await pingDb(db);
    return {
      status: "ok" as const,
      db: connected ? ("connected" as const) : ("disconnected" as const),
    };
  });
}