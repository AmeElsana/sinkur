"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

export type Status = { state: "trial" | "active" | "grace" | "lapsed" | "trial_ended"; plan: string | null; seats: number; features: string[]; daysLeft: number | null; endsAt: string | null; accountEmail: string | null; message: string; installationId: string; lastCheckedAt: string | null; lastCheckError: string | null; serverConfigured: boolean; keyConfigured: boolean; seatsInUse: number; licenseId: string | null };
const FEATURE_LABELS: Record<string, string> = { lan: "Network access for other office computers", multi_mailbox: "Several mailboxes", agreements: "Recurring agreements", priority_support: "Priority support" };
const STATE_LABEL: Record<Status["state"], [string, string]> = { trial: ["Free trial", "badge--success"], active: ["Active", "badge--success"], grace: ["Renewal due", "badge--warning"], lapsed: ["Ended", "badge--warning"], trial_ended: ["Trial ended", "badge--warning"] };
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "—");

export function LicensePanel({ status }: { status: Status }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<{ [k: string]: unknown }>, ok: (r: { [k: string]: unknown }) => string) => {
    setBusy(true);
    setMsg(null);
    try { const r = await fn(); setMsg({ tone: "muted", text: ok(r) }); router.refresh(); } catch (e) { setMsg({ tone: "error", text: e instanceof Error ? e.message : "Failed." }); } finally { setBusy(false); }
  };
  const [label, badge] = STATE_LABEL[status.state];
  const connect = async (provider: string) => {
    setBusy(true);
    try {
      const r = await sendOps("license/connect/start", "POST", { provider, redirectUri: `${window.location.origin}/api/license/callback` });
      window.location.assign(r.authorizeUrl);
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : "Sign-in is not available." });
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <section className="panel" aria-label="License status">
        <div className="section-heading"><h2 className="panel-title">Status</h2><span className={`badge ${badge}`}>{label}</span></div>
        <p className="panel-desc">{status.message}</p>
        <dl className="detail-grid">
          <div><dt>Plan</dt><dd>{status.plan ? status.plan[0]!.toUpperCase() + status.plan.slice(1) : "None"}</dd></div>
          <div><dt>Accounts</dt><dd>{status.seatsInUse} of {status.seats} seat{status.seats === 1 ? "" : "s"}</dd></div>
          <div><dt>{status.state === "grace" || status.state === "lapsed" ? "Grace period ends" : status.state === "trial" || status.state === "trial_ended" ? "Trial ends" : "Renews or ends"}</dt><dd>{date(status.endsAt)}</dd></div>
          {status.accountEmail && <div><dt>Sinkur account</dt><dd>{status.accountEmail}</dd></div>}
        </dl>
        <h3 className="panel-subtitle">Included</h3>
        <ul className="record-links">{Object.entries(FEATURE_LABELS).map(([k, v]) => <li key={k}>{status.features.includes(k) ? "✓" : "—"} {v}</li>)}</ul>
        {status.lastCheckError && <p className="alert alert--muted">The license server could not be reached on {date(status.lastCheckedAt)}. Nothing changes while it is unavailable; Sinkur tries again later.</p>}
        {status.licenseId && (
          <div className="btn-group" style={{ marginTop: "var(--space-4)" }}>
            {status.serverConfigured && <button className="btn btn-secondary" disabled={busy} onClick={() => void act(() => sendOps("license/refresh", "POST", {}), (r) => (r.refreshed ? "License renewed." : `Could not reach the license server${r.error ? ` (${r.error})` : ""}. Your license is unchanged.`))}>Check for renewal</button>}
            <button className="btn btn-secondary" disabled={busy} onClick={() => { if (window.confirm("Remove the license from this computer? Your records are not affected.")) void act(() => sendOps("license", "DELETE"), () => "License removed from this computer."); }}>Remove license</button>
          </div>
        )}
      </section>
      <section className="panel" aria-label="Activate">
        <h2 className="panel-title">Activate</h2>
        {!status.keyConfigured ? <p className="alert alert--muted">This copy of Sinkur was built without a license key, so licenses cannot be checked. The trial and all records work as usual.</p> : (
          <>
            <p className="panel-desc">Sign in with the account you bought Sinkur with, or paste the license key from your receipt. Signing in sends only this installation&apos;s id, the Sinkur version and how many accounts you have; never customer or job records.</p>
            <div className="btn-group">
              {(["google", "microsoft", "email"] as const).map((p) => <button key={p} className="btn btn-secondary" disabled={busy || !status.serverConfigured} onClick={() => void connect(p)}>{p === "google" ? "Sign in with Google" : p === "microsoft" ? "Sign in with Microsoft" : "Sign in with email"}</button>)}
            </div>
            {!status.serverConfigured && <p className="panel-desc">Account sign-in is not available in this copy. Paste a license key instead.</p>}
            <form className="settings-row" style={{ marginTop: "var(--space-4)" }} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act(() => sendOps("license/activate", "POST", { token: String(f.get("token") ?? "") }), () => "License activated."); }}>
              <label className="record-field" style={{ flex: 1 }}><span>License key</span><input className="input" name="token" required autoComplete="off" spellCheck={false} /></label>
              <button className="btn btn-primary" disabled={busy}>Activate</button>
            </form>
          </>
        )}
        <p className="panel-desc" style={{ marginTop: "var(--space-3)" }}>Installation id: <code>{status.installationId}</code></p>
      </section>
      {msg && <p role={msg.tone === "error" ? "alert" : "status"} className={`alert alert--${msg.tone}`}>{msg.text}</p>}
    </div>
  );
}
