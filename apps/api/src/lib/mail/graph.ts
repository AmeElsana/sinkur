import { CheckpointExpiredError, providerFetch, type FetchLike } from "./errors.js";
import type { MailAdapter } from "./types.js";

const API = process.env.SINKUR_GRAPH_API_BASE ?? "https://graph.microsoft.com/v1.0";

/** Microsoft 365 / Outlook.com through Microsoft Graph with the read-only Mail.Read scope. */
export function graphAdapter(token: () => Promise<string>, fetchImpl: FetchLike = fetch, base = API): MailAdapter {
  const get = async (url: string) => providerFetch(fetchImpl, url.startsWith("http") ? url : base + url, await token(), { headers: { prefer: 'odata.maxpagesize=50, IdType="ImmutableId"' } });
  const sameHost = (url: string) => {
    // Continuation links must stay on the Graph host so a tampered checkpoint cannot redirect the token.
    if (new URL(url).origin !== new URL(base).origin) throw new Error("unexpected continuation host");
    return url;
  };
  return {
    async address() {
      const res = await get("/me?$select=mail,userPrincipalName");
      const me = (await res.json()) as { mail?: string | null; userPrincipalName?: string };
      return String(me.mail ?? me.userPrincipalName ?? "").toLowerCase();
    },
    async startIncremental(since) {
      // Walk the inbox delta from `since` to obtain a deltaLink; the window import fetches the actual history.
      let url: string | null = `/me/mailFolders/inbox/messages/delta?$select=id&$filter=receivedDateTime+ge+${since.toISOString()}`;
      for (let i = 0; url && i < 200; i++) {
        const body = (await (await get(url)).json()) as { "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
        if (body["@odata.deltaLink"]) return sameHost(body["@odata.deltaLink"]);
        url = body["@odata.nextLink"] ? sameHost(body["@odata.nextLink"]) : null;
      }
      throw new Error("could not establish Outlook change tracking");
    },
    async listIncremental(deltaLink, cursor) {
      const res = await get(sameHost(cursor ?? deltaLink));
      if (res.status === 410 || res.status === 404) throw new CheckpointExpiredError();
      const body = (await res.json()) as { value?: { id: string; "@removed"?: unknown }[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
      return {
        ids: (body.value ?? []).filter((m) => !m["@removed"]).map((m) => m.id),
        cursor: body["@odata.nextLink"] ? sameHost(body["@odata.nextLink"]) : null,
        token: body["@odata.deltaLink"] ? sameHost(body["@odata.deltaLink"]) : null,
      };
    },
    async listWindow(from, to, cursor) {
      const filter = [`receivedDateTime ge ${from.toISOString()}`, to ? `receivedDateTime lt ${to.toISOString()}` : ""].filter(Boolean).join(" and ");
      const url = cursor ? sameHost(cursor) : `/me/messages?$select=id,isDraft&$orderby=receivedDateTime desc&$top=50&$filter=${encodeURIComponent(filter)}`;
      const body = (await (await get(url)).json()) as { value?: { id: string; isDraft?: boolean }[]; "@odata.nextLink"?: string };
      return { ids: (body.value ?? []).filter((m) => !m.isDraft).map((m) => m.id), cursor: body["@odata.nextLink"] ? sameHost(body["@odata.nextLink"]) : null };
    },
    async fetchRaw(id) {
      const res = await get(`/me/messages/${encodeURIComponent(id)}/$value`);
      if (res.status === 404) return null;
      return { raw: Buffer.from(await res.arrayBuffer()), folder: "Mailbox" };
    },
  };
}
