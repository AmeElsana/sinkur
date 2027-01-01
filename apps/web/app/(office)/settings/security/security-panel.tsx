"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

type Backups = { directory: string; files: { fileName: string; bytes: number; createdAt: string }[]; runs: { id: string; kind: string; fileName: string; status: string; error: string | null; createdAt: string }[] };
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const when = (s: string) => new Date(s).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function SecurityPanel({ security, backups }: { security: { lanEnabled: boolean; authMode: "dev" | "local"; backupDir: string } | null; backups: Backups | null }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Record<string, { tone: "error" | "muted"; text: string } | null>>({});
  const [busy, setBusy] = useState(false);
  const run = async (key: string, fn: () => Promise<{ [k: string]: unknown }>, ok: (r: { [k: string]: unknown }) => string) => {
    setBusy(true);
    setMsg((m) => ({ ...m, [key]: null }));
    try { const r = await fn(); setMsg((m) => ({ ...m, [key]: { tone: "muted", text: ok(r) } })); router.refresh(); } catch (e) { setMsg((m) => ({ ...m, [key]: { tone: "error", text: e instanceof Error ? e.message : "Failed." } })); } finally { setBusy(false); }
  };
  const show = (k: string) => msg[k] ? <p role={msg[k]!.tone === "error" ? "alert" : "status"} className={`alert alert--${msg[k]!.tone}`}>{msg[k]!.text}</p> : null;
  return (
    <div className="stack">
      {security && (
        <section className="panel" aria-label="Network access">
          <h2 className="panel-title">Network access</h2>
          <p className="panel-desc">{security.authMode === "local" ? "Everyone signs in with their own account." : "Development mode: sign-in is not required on this computer. Turn on local accounts before allowing network access."} Network access lets other computers on your office network open Sinkur. It is off by default, and data never leaves your network.</p>
          <label><input type="checkbox" checked={security.lanEnabled} disabled={busy || (security.authMode !== "local" && !security.lanEnabled)} onChange={(e) => void run("lan", () => sendOps("security", "PUT", { lanEnabled: e.target.checked }), (r) => (r.lanEnabled ? "Network access is on. Restart Sinkur with network access enabled for other computers to connect." : "Network access is off."))} /> Allow other computers on my network to sign in</label>
          {show("lan")}
        </section>
      )}
      {!backups ? <p className="alert alert--error">You do not have access to backups, or they are unavailable.</p> : (
        <section className="panel" aria-label="Backups">
          <div className="section-heading"><h2 className="panel-title">Backups</h2><button className="btn btn-primary" disabled={busy} onClick={() => void run("backup", () => sendOps("backups", "POST", {}), (r) => `Backup saved (${r.rows} records).`)}>Back up now</button></div>
          <p className="panel-desc">Backups are saved in <code>{backups.directory}</code>. Restoring here keeps current accounts, permissions and network settings. A new installation imports the accounts from the backup. Reconnect your mailboxes on the new computer.</p>
          {show("backup")}
          {backups.files.length ? (
            <table className="data-table">
              <thead><tr><th>Backup</th><th>Size</th><th /></tr></thead>
              <tbody>{backups.files.map((f) => (
                <tr key={f.fileName}>
                  <td>{when(f.createdAt)}{f.fileName.includes("before-restore") ? " · automatic, before a restore" : ""}<small style={{ display: "block" }}>{f.fileName}</small></td>
                  <td>{size(f.bytes)}</td>
                  <td className="btn-group">
                    <a className="btn btn-secondary" href={`/api/backups/${encodeURIComponent(f.fileName)}`}>Download</a>
                    <button className="btn btn-secondary" disabled={busy} onClick={() => {
                      if (!window.confirm(`Restore this backup from ${when(f.createdAt)}?\n\nSinkur saves a safety backup, then replaces business records and signs everyone out. Current accounts, permissions and network settings stay in place.`)) return;
                      void run("restore", () => sendOps("backups/restore", "POST", { fileName: f.fileName, confirm: f.fileName }), (r) => `Restored ${r.rows} records.${r.mailAccountsToReconnect ? ` Reconnect ${r.mailAccountsToReconnect} mailbox(es) in Email accounts.` : ""} Everyone needs to sign in again.`);
                    }}>Restore</button>
                  </td>
                </tr>))}</tbody>
            </table>
          ) : <p className="alert alert--muted">No backups yet.</p>}
          {show("restore")}
          {backups.runs.length > 0 && <details style={{ marginTop: "var(--space-4)" }}><summary>History</summary><ul className="record-links">{backups.runs.map((r) => <li key={r.id}>{when(r.createdAt)} · {r.kind} · {r.status}{r.error ? ` · ${r.error}` : ""}</li>)}</ul></details>}
        </section>
      )}
    </div>
  );
}
