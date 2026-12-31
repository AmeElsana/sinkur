"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type Catalog = { trades: { id: string; label: string }[]; teamSizes: { id: string; label: string }[] };
export type BusinessProfile = {
  businessName: string;
  trades: string[];
  teamSize: string;
  phone: string | null;
  email: string | null;
  serviceArea: string | null;
  emailSetup: string;
};
export type ProfileResponse = { profile: BusinessProfile | null; onboardingCompleted: boolean; catalog: Catalog };

type Mode = "onboarding" | "settings";

export function BusinessProfileForm({ data, mode }: { data: ProfileResponse; mode: Mode }) {
  const router = useRouter();
  const p = data.profile;
  const [name, setName] = useState(p?.businessName ?? "");
  const [trades, setTrades] = useState<string[]>(p?.trades ?? []);
  const [teamSize, setTeamSize] = useState(p?.teamSize ?? "");
  const [phone, setPhone] = useState(p?.phone ?? "");
  const [email, setEmail] = useState(p?.email ?? "");
  const [area, setArea] = useState(p?.serviceArea ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const toggle = (id: string) => setTrades((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  async function save(emailSetup: "connect" | "later", completeOnboarding: boolean) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (!name.trim()) throw new Error("Enter your business name.");
      if (!trades.length) throw new Error("Choose at least one trade.");
      if (!teamSize) throw new Error("Choose your team size.");
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ businessName: name, trades, teamSize, phone, email, serviceArea: area, emailSetup, completeOnboarding }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message ?? result.error ?? "Could not save your business profile.");
      if (mode === "onboarding" && completeOnboarding) {
        router.replace(emailSetup === "connect" ? "/settings/email" : "/");
        router.refresh();
        return;
      }
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your business profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="profile-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save((p?.emailSetup as "connect" | "later") ?? "later", mode === "onboarding");
      }}
    >
      <label className="field">
        <span>Business name</span>
        <input className="input" name="businessName" value={name} maxLength={180} required onChange={(e) => setName(e.target.value)} />
      </label>
      <fieldset className="profile-trades">
        <legend>Trades you work in</legend>
        <p className="profile-hint">Choose every trade that applies. Sinkur uses them to recognize work in your email and to suggest a dashboard layout.</p>
        <div className="profile-chips">
          {data.catalog.trades.map((t) => (
            <label key={t.id} className="profile-chip" data-checked={trades.includes(t.id) || undefined}>
              <input type="checkbox" checked={trades.includes(t.id)} onChange={() => toggle(t.id)} />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>Team size</span>
        <select className="input" name="teamSize" value={teamSize} required onChange={(e) => setTeamSize(e.target.value)}>
          <option value="">Choose…</option>
          {data.catalog.teamSizes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <div className="profile-row">
        <label className="field">
          <span>Business phone (optional)</span>
          <input className="input" name="phone" value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          <span>Business email (optional)</span>
          <input className="input" name="email" type="email" value={email} maxLength={320} onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Service area (optional)</span>
        <input className="input" name="serviceArea" value={area} maxLength={240} placeholder="e.g. Northern Virginia" onChange={(e) => setArea(e.target.value)} />
      </label>
      {mode === "onboarding" ? (
        <div className="wizard-footer">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save("connect", true)}>
            {busy ? "Saving…" : "Save and connect email"}
          </button>
          <button className="btn" type="button" disabled={busy} onClick={() => void save("later", true)}>
            Skip email for now and open dashboard
          </button>
        </div>
      ) : (
        <div className="wizard-footer">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </div>
      )}
      {saved && <p role="status" className="alert alert--muted">Business profile saved.</p>}
      {error && <p role="alert" className="alert alert--error">{error}</p>}
    </form>
  );
}
