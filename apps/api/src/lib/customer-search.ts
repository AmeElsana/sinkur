import { sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";

export async function refreshCustomerSearchVector(
  db: Db,
  customerId: string,
  name: string,
  email: string | null,
) {
  const doc = `${name} ${email ?? ""}`.trim();
  await db.execute(
    sql`UPDATE customers SET search_vector = to_tsvector('simple', ${doc}) WHERE id = ${customerId}`,
  );
}