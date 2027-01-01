import { LoginForm } from "./login-form";
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const tenant = process.env.DEV_TENANT_ID;
  const status = tenant
    ? await fetch(`${process.env.API_URL ?? "http://127.0.0.1:3001"}/v1/tenants/${tenant}/auth/status`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    : null;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <main className="login-shell">
      <div className="login-card">
        <p className="login-brand">Sinkur</p>
        {!status ? <p role="alert" className="alert alert--error">Sinkur&apos;s background service is not responding. Restart Sinkur and try again.</p> : <LoginForm firstRun={!status.hasUsers} next={safeNext} />}
      </div>
    </main>
  );
}
