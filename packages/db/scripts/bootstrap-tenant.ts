import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { tenants, staffMemberships } from "../src/schema/tenancy.js";

const databaseUrl = process.env.DATABASE_URL;
const secret = process.env.TENANT_BOOTSTRAP_SECRET;
const tenantSlug = process.env.BOOTSTRAP_TENANT_SLUG ?? "pilot";
const tenantName = process.env.BOOTSTRAP_TENANT_NAME ?? "Pilot Tenant";
const adminClerkId = process.env.BOOTSTRAP_ADMIN_CLERK_USER_ID ?? "user_bootstrap_admin";
const techClerkId = process.env.BOOTSTRAP_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";

async function main() {
  if (!databaseUrl) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  if (!secret || secret === "change-me-local-only") {
    console.error("Set TENANT_BOOTSTRAP_SECRET to a non-default value");
    process.exit(1);
  }

  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client);

  const existing = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, tenantSlug))
    .limit(1);

  if (existing.length > 0) {
    const tenant = existing[0]!;
    await ensureTechnician(db, tenant.id, techClerkId);
    console.log(
      JSON.stringify({
        tenantId: tenant.id,
        slug: tenantSlug,
        adminClerkId,
        technicianClerkId: techClerkId,
        note: "tenant_already_existed",
      }),
    );
    await client.end();
    return;
  }

  const [tenant] = await db
    .insert(tenants)
    .values({ slug: tenantSlug, name: tenantName })
    .returning();

  await db.insert(staffMemberships).values({
    tenantId: tenant!.id,
    clerkUserId: adminClerkId,
    role: "admin",
  });

  await ensureTechnician(db, tenant!.id, techClerkId);

  console.log(
    JSON.stringify({
      tenantId: tenant!.id,
      slug: tenantSlug,
      adminClerkId,
      technicianClerkId: techClerkId,
    }),
  );
  await client.end();
}

async function ensureTechnician(
  db: ReturnType<typeof drizzle>,
  tenantId: string,
  techClerkId: string,
) {
  const byTech = await db
    .select()
    .from(staffMemberships)
    .where(eq(staffMemberships.clerkUserId, techClerkId));
  const onTenant = byTech.find((m) => m.tenantId === tenantId);
  if (!onTenant) {
    await db.insert(staffMemberships).values({
      tenantId,
      clerkUserId: techClerkId,
      role: "technician",
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});