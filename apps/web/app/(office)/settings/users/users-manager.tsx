"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

export type UserRow = { id: string; email: string; displayName: string; rolePreset: string; roleLabel: string; permissionOverrides: { grant?: string[]; revoke?: string[] }; permissions: string[]; active: boolean; mustChangePassword: boolean; lockedUntil: string | null; lastLoginAt: string | null };
export type RoleRow = { id: string; label: string; permissions: string[] };
const LABELS: Record<string, string> = {
  "office.access": "Office pages and records",
  "records.review": "Review records from email",
  "schedule.manage": "Schedule and dispatch",
  "billing.finalize": "Finalize invoices and record payments",
  "settings.manage": "Business settings, templates, team directory",
  "users.manage": "Users and roles",
  "backup.manage": "Backups and restore",
  "field.access": "Field views of assigned jobs",
};

export function UsersManager({ users, roles, permissions }: { users: UserRow[]; roles: RoleRow[]; permissions: string[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ tone: "muted", text: ok }); router.refresh(); return true; } catch (e) { setMsg({ tone: "error", text: e instanceof Error ? e.message : "Could not save." }); return false; }
  };
  const presetOf = (id: string) => roles.find((r) => r.id === id)?.permissions ?? [];
  return (
    <div className="stack">
      {msg && <p role={msg.tone === "error" ? "alert" : "status"} className={`alert alert--${msg.tone}`}>{msg.text}</p>}
      {users.length === 0 ? <p className="alert alert--muted">No accounts yet. Sign-in with local accounts starts once the owner account is created on the sign-in screen.</p> : (
        <table className="data-table">
          <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}>
              <td>{u.displayName}<small style={{ display: "block" }}>{u.email}</small></td>
              <td>{u.roleLabel}{(u.permissionOverrides.grant?.length || u.permissionOverrides.revoke?.length) ? " (customized)" : ""}</td>
              <td>{!u.active ? <span className="badge">Off</span> : u.lockedUntil && Date.parse(u.lockedUntil) > Date.now() ? <span className="badge badge--warning">Locked</span> : u.mustChangePassword ? <span className="badge badge--warning">Must set password</span> : <span className="badge badge--success">Active</span>}</td>
              <td>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Never"}</td>
              <td><button className="text-action" onClick={() => setEditing(editing === u.id ? null : u.id)}>{editing === u.id ? "Close" : "Edit"}</button></td>
            </tr>))}</tbody>
        </table>
      )}
      {editing && (() => {
        const u = users.find((x) => x.id === editing)!;
        return (
          <section className="panel" aria-label={`Edit ${u.displayName}`}>
            <h2 className="panel-title">{u.displayName}</h2>
            <form className="stack" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const preset = String(f.get("role"));
              const chosen = new Set(f.getAll("perm").map(String));
              const base = new Set(presetOf(preset));
              const grant = permissions.filter((p) => chosen.has(p) && !base.has(p));
              const revoke = permissions.filter((p) => !chosen.has(p) && base.has(p));
              void act(() => sendOps(`users/${u.id}`, "PATCH", { rolePreset: preset, permissionOverrides: { grant, revoke } }), "Role and permissions saved.");
            }}>
              <label className="record-field"><span>Role</span><select className="input" name="role" defaultValue={u.rolePreset}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
              <fieldset className="record-field person-trades"><span>Permissions</span><div>{permissions.map((p) => <label key={p}><input type="checkbox" name="perm" value={p} defaultChecked={u.permissions.includes(p)} /> {LABELS[p] ?? p}</label>)}</div></fieldset>
              <div className="btn-group"><button className="btn btn-primary">Save</button></div>
            </form>
            <div className="btn-group" style={{ marginTop: "var(--space-4)" }}>
              <button className="btn btn-secondary" onClick={() => void act(() => sendOps(`users/${u.id}`, "PATCH", { active: !u.active }), u.active ? "Account turned off and signed out." : "Account turned on.")}>{u.active ? "Turn off account" : "Turn on account"}</button>
              {u.lockedUntil && <button className="btn btn-secondary" onClick={() => void act(() => sendOps(`users/${u.id}`, "PATCH", { unlock: true }), "Unlocked.")}>Unlock</button>}
              <button className="btn btn-secondary" onClick={() => { const pw = window.prompt("New temporary password (at least 10 characters). They will choose their own when they sign in."); if (pw) void act(() => sendOps(`users/${u.id}`, "PATCH", { temporaryPassword: pw }), "Temporary password set. They have been signed out."); }}>Reset password</button>
            </div>
          </section>
        );
      })()}
      <section className="panel">
        <div className="section-heading"><h2 className="panel-title">Add a user</h2>{!adding && <button className="btn btn-secondary" onClick={() => setAdding(true)}>Add user</button>}</div>
        {adding && (
          <form className="person-form" onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const ok = await act(() => sendOps("users", "POST", { displayName: f.get("name"), email: f.get("email"), rolePreset: f.get("role"), temporaryPassword: f.get("password") }), "User added. Give them the temporary password; they choose their own at first sign-in.");
            if (ok) { form.reset(); setAdding(false); }
          }}>
            <label className="record-field"><span>Name</span><input className="input" name="name" required /></label>
            <label className="record-field"><span>Email</span><input className="input" name="email" type="email" required /></label>
            <label className="record-field"><span>Role</span><select className="input" name="role" defaultValue="dispatcher">{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
            <label className="record-field"><span>Temporary password</span><input className="input" name="password" type="text" required minLength={10} autoComplete="off" /></label>
            <div className="btn-group"><button className="btn btn-primary">Add user</button><button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        )}
      </section>
    </div>
  );
}
