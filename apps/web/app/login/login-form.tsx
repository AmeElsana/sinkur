"use client";
import { useState } from "react";

export function LoginForm({ firstRun, next }: { firstRun: boolean; next: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const f = new FormData(e.currentTarget);
        const body = firstRun
          ? { displayName: f.get("name"), email: f.get("email"), password: f.get("password") }
          : { email: f.get("email"), password: f.get("password") };
        if (firstRun && f.get("password") !== f.get("confirm")) {
          setError("The passwords do not match.");
          setBusy(false);
          return;
        }
        const res = await fetch(`/api/auth/${firstRun ? "bootstrap" : "login"}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
        const data = res ? await res.json().catch(() => ({})) : {};
        if (!res?.ok) {
          setError(data.message ?? "Could not sign in.");
          setBusy(false);
          return;
        }
        window.location.assign(data.user?.mustChangePassword ? "/account?first=1" : next);
      }}
    >
      <h1 className="login-title">{firstRun ? "Create the owner account" : "Sign in"}</h1>
      {firstRun && <p className="panel-desc">This account can add the rest of your team. Your data stays on this computer.</p>}
      {firstRun && <label className="record-field"><span>Your name</span><input className="input" name="name" required autoComplete="name" /></label>}
      <label className="record-field"><span>Email</span><input className="input" name="email" type="email" required autoComplete="username" /></label>
      <label className="record-field"><span>Password</span><input className="input" name="password" type="password" required minLength={firstRun ? 10 : 1} autoComplete={firstRun ? "new-password" : "current-password"} /></label>
      {firstRun && <label className="record-field"><span>Confirm password</span><input className="input" name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>}
      {error && <p role="alert" className="alert alert--error">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>{firstRun ? "Create account" : "Sign in"}</button>
    </form>
  );
}
