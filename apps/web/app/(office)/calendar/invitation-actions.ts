"use server";

import { apiPost } from "@/lib/api-mutate";

function root() {
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant || process.env.SINKUR_VISIT_PREVIEW !== "1" || process.env.SINKUR_LAN === "1") {
    throw new Error("Preview disabled");
  }
  return `/v1/tenants/${tenant}/visit-invitations`;
}

export async function issueInvitation() {
  const origin = new URL(process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001");
  if (!["localhost", "127.0.0.1"].includes(origin.hostname)) throw new Error("Local preview only");
  origin.hostname = "127.0.0.1";
  const { item, secret } = await apiPost<{ item: { id: string }; secret: string }>(root(), {});
  return { id: item.id, link: `${origin.origin}/visit#${secret}` };
}

export async function revokeInvitation(id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid invitation");
  await apiPost(root() + "/" + id + "/revoke", {});
}
