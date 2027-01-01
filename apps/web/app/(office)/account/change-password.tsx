"use client";
import { useState } from "react";

export function ChangePassword({ first }: { first: boolean }) {
  const [msg, setMsg] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  return (
    <form className="panel stack" style={{ maxWidth: 420 }} onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      if (f.get("next") !== f.get("confirm")) return setMsg({ tone: "error", text: "The new passwords do not match." });
      const res = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ current: f.get("current"), next: f.get("next") }) }).catch(() => null);
      const data = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) return setMsg({ tone: "error", text: data.message ?? "Could not change the password." });
      form.reset();
      if (first) window.location.assign("/");
      else setMsg({ tone: "muted", text: "Password changed." });
    }}>
      <label className="record-field"><span>{first ? "Temporary password" : "Current password"}</span><input className="input" type="password" name="current" required autoComplete="current-password" /></label>
      <label className="record-field"><span>New password (at least 10 characters)</span><input className="input" type="password" name="next" required minLength={10} autoComplete="new-password" /></label>
      <label className="record-field"><span>Confirm new password</span><input className="input" type="password" name="confirm" required minLength={10} autoComplete="new-password" /></label>
      <button className="btn btn-primary">Change password</button>
      {msg && <p role={msg.tone === "error" ? "alert" : "status"} className={`alert alert--${msg.tone}`}>{msg.text}</p>}
    </form>
  );
}
