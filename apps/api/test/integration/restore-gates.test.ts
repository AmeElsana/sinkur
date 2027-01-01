import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  createDb, customers, invoices, invoiceLines, payments,
  processorSandboxSettlements, securitySettings, staffMemberships, tenants,
} from "@sinkur/db";
import { createBackup, restoreBackup } from "../../src/lib/backup.js";
import { localSubject } from "../../src/lib/local-auth.js";

const enabled = Boolean(process.env.DEV_TENANT_ID && process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL);
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const owner = { email: "owner@fictional.example", password: "fictional-owner-123" };

describe.runIf(enabled)("restore into an existing business", () => {
  let db: ReturnType<typeof createDb>;
  let tenantId: string;
  let dir: string;
  let token: string;

  async function api(path: string, body?: object, session = token) {
    const response = await fetch(`${base}/v1/tenants/${tenantId}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "idempotency-key": randomUUID(), "x-sinkur-session": session },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  beforeAll(() => { db = createDb(process.env.DATABASE_URL!); });
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "sinkur-restore-gates-"));
    const [tenant] = await db.insert(tenants).values({ slug: randomUUID(), name: "Fictional Restore Co" }).returning();
    tenantId = tenant!.id;
    const setup = await api("/auth/bootstrap", { ...owner, displayName: "Owner" }, "");
    expect(setup.status).toBe(201);
    token = setup.body.token;
  });
  afterEach(async () => {
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    await rm(dir, { force: true, recursive: true });
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("keeps later revocations, credential changes and network settings, invalidating old sessions", async () => {
    const email = "office@fictional.example";
    const password = "temporary-office-1";
    const added = await api("/users", { email, displayName: "Office", rolePreset: "dispatcher", temporaryPassword: password });
    expect(added.status).toBe(201);
    const userId = added.body.user.id;
    const staff = await api("/auth/login", { email, password });
    expect((await api("/customers", undefined, staff.body.token)).status).toBe(200);
    await db.insert(securitySettings).values({ tenantId, lanEnabled: true });
    const backup = await createBackup(db, tenantId, { dir });

    const subject = localSubject(userId);
    expect((await api("/memberships/revoke", { clerkUserId: subject })).status).toBe(201);
    await db.update(securitySettings).set({ lanEnabled: false }).where(eq(securitySettings.tenantId, tenantId));
    const changed = "updated-owner-456";
    expect((await api("/auth/password", { current: owner.password, next: changed })).status).toBe(200);
    await db.insert(staffMemberships).values({ tenantId, role: "technician", clerkUserId: "new-tech" });
    await restoreBackup(db, backup.path, { dir });

    for (const session of [token, staff.body.token]) expect((await api("/customers", undefined, session)).status).toBe(401);
    expect((await api("/auth/login", owner)).status).toBe(401);
    const renewed = await api("/auth/login", { ...owner, password: changed });
    expect(renewed.status).toBe(200);
    expect((await api("/security", undefined, renewed.body.token)).body.lanEnabled).toBe(false);
    const current = await db.select().from(staffMemberships).where(eq(staffMemberships.tenantId, tenantId));
    expect(current.some((m) => m.clerkUserId === "new-tech")).toBe(true);
    const denied = await api("/auth/login", { email, password });
    expect(denied.status).toBe(200);
    const access = await api("/customers", undefined, denied.body.token);
    expect(access.status).toBe(403);
    expect(access.body.error).toBe("membership_revoked");
  });

  it("restores matching allocations and refuses a rewind across posting or reversal", async () => {
    const [customer] = await db.insert(customers).values({tenantId, name:"Deposit test"}).returning();
    const [invoice] = await db.insert(invoices).values({
      tenantId, customerId:customer!.id, legacyInvoiceRef:"DEMO-1", status:"issued",
    }).returning();
    const invoiceId = invoice!.id;
    await db.insert(invoiceLines).values({tenantId, invoiceId, amountCents:10000, description:"Demo work"});
    const before = await api("/backups", {});
    expect(before.status).toBe(201);
    const receipt = await api("/receipts/post",{
      method:"ach", reference:"ACH-001", source:"Operating", payer:"Demo",
      received:"2025-02-01", amount:5000, verified:true, allocations:[{invoiceId,cents:5000}],
    });
    expect(receipt.status).toBe(200);
    const refused = await api("/backups/restore", {fileName:before.body.fileName, confirm:before.body.fileName});
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("receipt_conflict");
    const after = await createBackup(db,tenantId,{dir,label:"after-payment"});
    await restoreBackup(db,after.path,{dir});
    token=(await api("/auth/login",owner)).body.token;
    expect((await api("/receipts")).body.invoices[0].balance).toBe(5000);
    expect((await api("/receipts/reverse",{id:receipt.body.id,reason:"Deposit returned"})).status).toBe(200);
    await expect(restoreBackup(db,after.path,{dir})).rejects.toMatchObject({code:"receipt_conflict"});
    expect((await api("/receipts")).body.invoices[0].balance).toBe(10000);
  },30000);

  it("retains a second sandbox settlement across restore and blocks new collection until reconciled", async () => {
    const [customer] = await db.insert(customers).values({ tenantId, name: "Fictional Customer" }).returning();
    const [invoice] = await db.insert(invoices).values({
      tenantId, customerId: customer!.id, legacyInvoiceRef: "OPEN-123", status: "issued",
    }).returning();
    const invoiceId = invoice!.id;
    await db.insert(invoiceLines).values({ tenantId, invoiceId, description: "Opening balance", amountCents: 5000 });
    const receipt = async (processorReference: string, amountCents: number) => {
      await db.insert(processorSandboxSettlements).values({ tenantId, invoiceId, processorReference, amountCents });
      expect((await api("/payments/reconcile", { invoiceId, processorReference })).status).toBe(200);
    };
    await receipt("pi_first", 3000);
    const backup = await createBackup(db, tenantId, { dir });
    await receipt("pi_second", 2000);
    await restoreBackup(db, backup.path, { dir });

    token = (await api("/auth/login", owner)).body.token;
    const cash = { invoiceId, method: "cash", receiptReference: "do-not-collect", amountCents: 2000 };
    const blocked = await api("/payments", cash);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({ error: "reconcile_required", processorReference: "pi_second" });
    const reconcile = () => api("/payments/reconcile", { invoiceId, processorReference: "pi_second" });
    expect((await reconcile()).status).toBe(200);
    expect((await reconcile()).body.error).toBe("already_reconciled");
    expect((await api("/payments", cash)).body.error).toBe("invoice_not_collectible");
    const recorded = await db.select().from(payments).where(eq(payments.invoiceId, invoiceId));
    expect(recorded.map((p) => p.amountCents).sort()).toEqual([2000, 3000]);
  });
});
