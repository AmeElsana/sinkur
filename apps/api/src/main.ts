import Fastify from "fastify";
import cors from "@fastify/cors";
import { createDb } from "@sinkur/db";
import { registerHealthRoutes } from "./routes/health.js";
import { registerTenantAuth } from "./plugins/tenant-auth.js";
import { registerCustomerRoutes } from "./routes/v1/customers.js";
import { registerJobRoutes } from "./routes/v1/jobs.js";
import { registerTodayRoutes } from "./routes/v1/today.js";
import { registerEmailWorkspace } from "./routes/v1/email-workspace.js";
import { registerEmailHistory } from "./routes/v1/email-history.js";
import { registerMailboxAnalysis } from "./routes/v1/mailbox-analysis.js";
import { registerProfitability } from "./routes/v1/profitability.js";
import { registerFieldCopilot } from "./routes/v1/field-copilot.js";
import { registerDispatchAssistant } from "./routes/v1/dispatch-assistant.js";
import { registerRevenueRecovery } from "./routes/v1/revenue-recovery.js";
import { registerBusinessProfile } from "./routes/v1/business-profile.js";
import { registerBooking } from "./routes/v1/booking.js";
import { registerInvitations } from "./routes/v1/invitations.js";
import { registerReview } from "./routes/v1/review.js";
import { registerMailAccounts } from "./routes/v1/mail-accounts.js";
import { registerRecords } from "./routes/v1/records.js";
import { registerOperations } from "./routes/v1/operations.js";
import { registerWorkforce } from "./routes/v1/workforce.js";
import { registerAccounts } from "./routes/v1/accounts.js";
import { registerSecurity } from "./routes/v1/security.js";
import { registerLicense } from "./routes/v1/license.js";
import { startMailScheduler } from "./lib/mail/accounts.js";
import { registerInvoiceRoutes } from "./routes/v1/invoices.js";
import { registerEstimateRoutes } from "./routes/v1/estimates.js";
import { registerMembershipRoutes } from "./routes/v1/memberships.js";
import { registerPaymentRoutes } from "./routes/v1/payments.js";
import { registerSearchRoutes } from "./routes/v1/search.js";
import { registerStripeWebhook } from "./routes/webhooks/stripe.js";
import "./types/auth.js";

const port = Number(process.env.API_PORT ?? 3001);
const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://sinkur:sinkur@localhost:5432/sinkur";
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

async function buildServer() {
  const app = Fastify({ logger: true });
  const db = createDb(databaseUrl);

  await app.register(cors, {
    origin: webOrigin,
    credentials: true,
  });

  await registerHealthRoutes(app, db);
  await registerTenantAuth(app, db);
  await registerCustomerRoutes(app, db);
  await registerJobRoutes(app, db);
  await registerTodayRoutes(app, db);
  await registerEmailWorkspace(app, db);
  await registerEmailHistory(app, db);
  await registerMailboxAnalysis(app, db);
  await registerProfitability(app, db);
  await registerFieldCopilot(app, db);
  await registerDispatchAssistant(app, db);
  await registerRevenueRecovery(app, db);
  await registerBusinessProfile(app, db);
  registerInvitations(app, db);
  registerBooking(app, db);
  await registerReview(app, db);
  await registerMailAccounts(app, db);
  await registerRecords(app, db);
  await registerOperations(app, db);
  await registerWorkforce(app, db);
  await registerAccounts(app, db);
  await registerSecurity(app, db);
  await registerLicense(app, db);
  await registerInvoiceRoutes(app, db);
  await registerEstimateRoutes(app, db);
  await registerMembershipRoutes(app, db);
  await registerPaymentRoutes(app, db);
  await registerSearchRoutes(app, db);
  await registerStripeWebhook(app, db);

  return app;
}

const app = await buildServer();

try {
  await app.listen({ port, host: process.env.API_HOST ?? "127.0.0.1" });
  const stopMail = startMailScheduler(createDb(databaseUrl), (msg) => app.log.info(msg));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { stopMail(); void app.close().finally(() => process.exit(0)); });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
