import { expect, test } from "@playwright/test";

test("@smoke unsigned Stripe notifications cannot post payments", async ({request}) => {
  const response = await request.post((process.env.API_URL ?? "http://127.0.0.1:3001") + "/webhooks/stripe", {
    data: { type: "payment_intent.succeeded", data: {object: {id:"synthetic",amount:1}} },
  });
  expect([400,503]).toContain(response.status());
  expect(["missing_signature","stripe_not_configured","webhook_not_configured"]).toContain((await response.json()).error);
});
