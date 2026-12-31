import { CheckpointExpiredError, providerFetch, type FetchLike } from "./errors.js";
import type { MailAdapter } from "./types.js";

const API = process.env.SINKUR_GMAIL_API_BASE ?? "https://gmail.googleapis.com/gmail/v1/users/me";
// Business mail only: skip spam, trash, drafts and Gmail's promotions/social tabs.
const EXCLUDE = "-in:spam -in:trash -in:drafts -category:promotions -category:social";

export function gmailAdapter(token: () => Promise<string>, fetchImpl: FetchLike = fetch, base = API): MailAdapter {
  const get = async (path: string) => providerFetch(fetchImpl, base + path, await token());
  return {
    async address() {
      const res = await get("/profile");
      return String(((await res.json()) as { emailAddress?: string }).emailAddress ?? "").toLowerCase();
    },
    async startIncremental() {
      const res = await get("/profile");
      return String(((await res.json()) as { historyId?: string }).historyId ?? "");
    },
    async listIncremental(historyId, cursor) {
      const qs = new URLSearchParams({ startHistoryId: historyId, historyTypes: "messageAdded", maxResults: "100" });
      if (cursor) qs.set("pageToken", cursor);
      const res = await get("/history?" + qs);
      if (res.status === 404) throw new CheckpointExpiredError();
      const body = (await res.json()) as { history?: { messagesAdded?: { message: { id: string; labelIds?: string[] } }[] }[]; nextPageToken?: string; historyId?: string };
      const ids = (body.history ?? []).flatMap((h) => h.messagesAdded ?? []).map((m) => m.message)
        .filter((m) => !(m.labelIds ?? []).some((l) => ["SPAM", "TRASH", "DRAFT", "CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL"].includes(l))).map((m) => m.id);
      return { ids: [...new Set(ids)], cursor: body.nextPageToken ?? null, token: body.nextPageToken ? null : body.historyId ?? historyId };
    },
    async listWindow(from, to, cursor) {
      const q = [`after:${Math.floor(from.getTime() / 1000)}`, to ? `before:${Math.floor(to.getTime() / 1000)}` : "", EXCLUDE].filter(Boolean).join(" ");
      const qs = new URLSearchParams({ q, maxResults: "100" });
      if (cursor) qs.set("pageToken", cursor);
      const res = await get("/messages?" + qs);
      const body = (await res.json()) as { messages?: { id: string }[]; nextPageToken?: string };
      return { ids: (body.messages ?? []).map((m) => m.id), cursor: body.nextPageToken ?? null };
    },
    async fetchRaw(id) {
      const res = await get(`/messages/${encodeURIComponent(id)}?format=raw`);
      if (res.status === 404) return null;
      const body = (await res.json()) as { raw?: string; labelIds?: string[] };
      if (!body.raw) return null;
      const labels = body.labelIds ?? [];
      return { raw: Buffer.from(body.raw, "base64url"), folder: labels.includes("SENT") ? "Sent" : labels.includes("INBOX") ? "INBOX" : "All Mail" };
    },
  };
}
