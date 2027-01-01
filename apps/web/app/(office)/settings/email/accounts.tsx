"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type MailAccount = {
  id: string; provider: "gmail" | "microsoft" | "imap" | "fixture"; address: string; status: "active" | "paused" | "needs_reauth" | "disconnected";
  historyTargetDays: number; historyCompletedDays: number; historyInProgressDays: number | null; syncing: boolean;
  lastSyncAt: string | null; lastSuccessAt: string | null; nextSyncAt: string; lastError: string | null; messagesSynced: number;
};
export type MailData = { accounts: MailAccount[]; providers: { gmail: boolean; microsoft: boolean; imap: boolean; fixture: boolean }; credentialStore: string };

const providerName = { gmail: "Gmail / Google Workspace", microsoft: "Outlook / Microsoft 365", imap: "Other email (IMAP)", fixture: "Synthetic test mailbox" } as const;
const storeName: Record<string, string> = { keychain: "macOS Keychain", dpapi: "Windows protected storage", secret_service: "system keyring", encrypted_file: "an encrypted file on this computer", memory: "memory only (test mode)" };
const historyLabel = (d: number) => (d === 0 || d >= 36500 ? "all history" : d === 7 ? "last 7 days" : `last ${d} days`);

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

async function call(path: string, method: string, body?: unknown) {
  const res = await fetch("/api/mail-accounts/" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message ?? json.error ?? "Request failed");
  return json;
}

function Status({ a }: { a: MailAccount }) {
  if (a.status === "needs_reauth") return <span className="badge badge--danger">Reconnect needed</span>;
  if (a.status === "paused") return <span className="badge">Paused</span>;
  if (a.status === "disconnected") return <span className="badge">Disconnected</span>;
  if (a.syncing) return <span className="badge badge--success">Syncing…</span>;
  if (a.lastError) return <span className="badge badge--warning">Retrying</span>;
  return <span className="badge badge--success">Connected</span>;
}

export function EmailAccounts({ data }: { data: MailData }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [imapOpen, setImapOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    // Keep "last synced" fresh and pick up background progress.
    const t = setInterval(() => { tick((n) => n + 1); router.refresh(); }, 15000);
    return () => clearInterval(t);
  }, [router]);
  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setError("");
    try { await fn(); router.refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(""); }
  }
  async function connect(provider: "gmail" | "microsoft", reconnectId?: string) {
    await act("connect-" + provider, async () => {
      const r = await call("oauth/start", "POST", { provider, reconnectId });
      window.location.assign(r.url);
    });
  }
  const live = data.accounts.filter((a) => a.status !== "disconnected");
  const old = data.accounts.filter((a) => a.status === "disconnected");
  return (
    <div className="stack">
      <section className="panel">
        <h2 className="panel-title">Connect an account</h2>
        <p className="panel-desc">Read-only access. You can connect several mailboxes; a message that reaches more than one is counted once. Sign-in details are kept in {storeName[data.credentialStore] ?? "secure storage"}, never in the Sinkur database.</p>
        <div className="btn-group">
          <button className="btn btn-primary" disabled={!data.providers.gmail || Boolean(busy)} onClick={() => void connect("gmail")}>Connect Gmail</button>
          <button className="btn btn-primary" disabled={!data.providers.microsoft || Boolean(busy)} onClick={() => void connect("microsoft")}>Connect Outlook</button>
          <button className="btn btn-secondary" aria-expanded={imapOpen} onClick={() => setImapOpen(!imapOpen)}>Other email (IMAP)</button>
          {data.providers.fixture && <button className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => { const address = prompt("Synthetic mailbox address"); if (address) void act("fixture", () => call("fixture", "POST", { address })); }}>Add synthetic test mailbox</button>}
        </div>
        {(!data.providers.gmail || !data.providers.microsoft) && <p className="panel-desc" style={{ marginTop: "var(--space-3)" }}>Google and Microsoft sign-in become available once this Sinkur build includes its registered sign-in clients. Until then, connect with IMAP and an app password, or import files from Project inbox.</p>}
        {imapOpen && (
          <form className="form-grid" style={{ marginTop: "var(--space-4)", maxWidth: 480 }} onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act("imap", async () => { await call("imap", "POST", { host: f.get("host"), port: 993, address: f.get("address"), password: f.get("password") }); setImapOpen(false); });
          }}>
            <div className="field"><label htmlFor="imap-address">Email address</label><input id="imap-address" className="input" name="address" type="email" required autoComplete="off" /></div>
            <div className="field"><label htmlFor="imap-host">IMAP server</label><input id="imap-host" className="input" name="host" required placeholder="imap.example.com" autoComplete="off" /></div>
            <div className="field"><label htmlFor="imap-password">App password</label><input id="imap-password" className="input" name="password" type="password" required autoComplete="new-password" /></div>
            <p className="panel-desc">Use an app password from your email provider, not your main password. Secure port 993 is used.</p>
            <div><button className="btn btn-primary" disabled={busy === "imap"}>{busy === "imap" ? "Checking…" : "Connect"}</button></div>
          </form>
        )}
      </section>
      {error && <p role="alert" className="alert alert--error">{error}</p>}
      <section>
        <h2 className="panel-title" style={{ marginBottom: "var(--space-3)" }}>Connected accounts</h2>
        {live.length ? (
          <ul className="review-list">
            {live.map((a) => (
              <li key={a.id} className="review-item mail-account" data-testid="mail-account">
                <Status a={a} />
                <div>
                  <h3>{a.address}</h3>
                  <p>{providerName[a.provider]} · {a.messagesSynced} {a.messagesSynced === 1 ? "message" : "messages"} · last synced {ago(a.lastSuccessAt)}</p>
                  <p>History: {a.historyInProgressDays ? `importing ${historyLabel(a.historyInProgressDays)}` : `${historyLabel(a.historyCompletedDays)} imported`}{a.historyCompletedDays < (a.historyTargetDays || 36500) && !a.historyInProgressDays ? ` · continuing to ${historyLabel(a.historyTargetDays)}` : ""}</p>
                  {a.lastError && <p className="mail-error">{a.lastError}</p>}
                </div>
                <div className="btn-group">
                  {a.status === "needs_reauth" && (a.provider === "gmail" || a.provider === "microsoft") && <button className="btn btn-primary" onClick={() => void connect(a.provider as "gmail" | "microsoft", a.id)}>Reconnect</button>}
                  {a.status === "active" && <button className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void act("sync-" + a.id, () => call(a.id + "/sync", "POST"))}>{busy === "sync-" + a.id ? "Starting…" : "Sync now"}</button>}
                  {a.status === "active" && <button className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void act("pause-" + a.id, () => call(a.id + "/pause", "POST"))}>Pause</button>}
                  {a.status === "paused" && <button className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void act("resume-" + a.id, () => call(a.id + "/resume", "POST"))}>Resume</button>}
                  <select className="input" aria-label={`History to import for ${a.address}`} value={a.historyTargetDays} disabled={Boolean(busy)} onChange={(e) => void act("history-" + a.id, () => call(a.id, "PATCH", { historyTargetDays: Number(e.target.value) }))}>
                    <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={0}>All history</option>
                  </select>
                  <button className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => { if (confirm(`Disconnect ${a.address}? Imported records stay in Sinkur; the saved sign-in is removed from this computer.`)) void act("del-" + a.id, () => call(a.id, "DELETE")); }}>Disconnect</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="alert alert--muted">No email accounts connected. Sinkur works without email; connect one whenever you are ready.</p>}
        {old.length > 0 && <p className="panel-desc" style={{ marginTop: "var(--space-3)" }}>Disconnected: {old.map((a) => a.address).join(", ")}. Connect again to resume where Sinkur left off.</p>}
      </section>
    </div>
  );
}
