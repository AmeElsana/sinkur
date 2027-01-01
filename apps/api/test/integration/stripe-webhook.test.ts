import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { createDb } from "@sinkur/db";
import { registerStripeWebhook } from "../../src/routes/webhooks/stripe.js";

it.runIf(process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL)("verifies original webhook bytes and posts concurrent retries once", async () => {
  const db = createDb(process.env.DATABASE_URL!);
  const q = db.$client;
  const app = Fastify();
  const tenantId = randomUUID(), invoiceId = randomUUID(), customer = randomUUID();
  const secret = randomUUID();
  const stripe = new Stripe("sk_test_fixture");
  vi.stubEnv("STRIPE_SECRET_KEY","sk_test_fixture");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET",secret);
  vi.stubEnv("STRIPE_WEBHOOK_DEV","0");
  try {
    await registerStripeWebhook(app,db);
    await q`insert into tenants(id,slug,name) values(${tenantId},${tenantId},'Synthetic')`;
    await q`insert into customers(id,tenant_id,name) values(${customer},${tenantId},'Demo')`;
    await q`insert into invoices(id,tenant_id,customer_id,status,legacy_invoice_ref) values(${invoiceId},${tenantId},${customer},'issued','fixture')`;
    await q`insert into invoice_lines(tenant_id,invoice_id,description,amount_cents) values(${tenantId},${invoiceId},'Demo',5000)`;
    const intent = {id:randomUUID(),currency:"usd",amount:5000,metadata:{tenantId,invoiceId}};
    const deliver = (tamper=false) => {
      const payload = JSON.stringify({type:"payment_intent.succeeded",data:{object:intent}},null,2);
      const signature = stripe.webhooks.generateTestHeaderString({payload,secret});
      return app.inject({method:"POST",url:"/webhooks/stripe",headers:{
        "content-type":"application/json","stripe-signature":signature,
      },payload:tamper ? payload+" " : payload});
    };
    expect((await deliver(true)).statusCode).toBe(400);
    const results = await Promise.all([deliver(),deliver()]);
    expect(results.map(r=>r.statusCode)).toEqual([200,200]);
    intent.id=randomUUID();
    expect((await deliver()).statusCode).toBe(409);
    expect(await q`select id from payments where tenant_id=${tenantId}`).toHaveLength(1);
    expect((await q`select status from invoices where id=${invoiceId}`)[0]?.status).toBe("paid");
  } finally {
    await app.close();
    await q`delete from payment_attempts where tenant_id=${tenantId}`;
    await q`delete from payments where tenant_id=${tenantId}`;
    await q`delete from invoices where tenant_id=${tenantId}`;
    await q`delete from tenants where id=${tenantId}`;
    await q.end();
    vi.unstubAllEnvs();
  }
});
