/**
 * Publisher tool: issues a signed license key offline (for pilots, manual sales, or the license server's own use).
 *
 *   tsx apps/api/scripts/issue-license.ts --key /secure/license.pem --email owner@example.com \
 *       --plan starter --seats 5 --expires 2027-12-31 [--features lan,agreements] [--grace 14] [--installation <id>]
 *
 * The private key never leaves the publisher. Copies of Sinkur check keys with SINKUR_LICENSE_PUBLIC_KEY.
 */
import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { validPayload, type LicensePayload } from "@sinkur/domain";

export function issueLicense(privateKeyPem: string, p: Omit<LicensePayload, "v" | "licenseId" | "issuedAt"> & { licenseId?: string; issuedAt?: string }) {
  const payload: LicensePayload = { v: 1, licenseId: p.licenseId ?? randomUUID(), issuedAt: p.issuedAt ?? new Date().toISOString(), accountEmail: p.accountEmail, plan: p.plan, seats: p.seats, features: p.features, expiresAt: p.expiresAt, graceDays: p.graceDays, installationId: p.installationId };
  if (!validPayload(payload)) throw new Error("Invalid license details.");
  const body = Buffer.from(JSON.stringify(payload));
  return `${body.toString("base64url")}.${sign(null, body, createPrivateKey(privateKeyPem)).toString("base64url")}`;
}

if (process.argv[1]?.endsWith("issue-license.ts")) {
  const arg = (n: string) => {
    const i = process.argv.indexOf(n);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const key = arg("--key");
  const email = arg("--email");
  const expires = arg("--expires");
  if (!key || !email || !expires) {
    console.error("Usage: issue-license.ts --key <private.pem> --email <account email> --expires <YYYY-MM-DD> [--plan starter|pro] [--seats N] [--features a,b] [--grace days] [--installation id]");
    process.exit(1);
  }
  const plan = (arg("--plan") ?? "starter") as "starter" | "pro";
  const features = (arg("--features") ?? (plan === "pro" ? "lan,multi_mailbox,agreements,priority_support" : "agreements")).split(",").filter(Boolean);
  console.log(issueLicense(readFileSync(key, "utf8"), { accountEmail: email, plan, seats: Number(arg("--seats") ?? 3), features, expiresAt: new Date(`${expires}T23:59:59Z`).toISOString(), graceDays: Number(arg("--grace") ?? 14), installationId: arg("--installation") ?? null }));
}
