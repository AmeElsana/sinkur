"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { AppNav } from "./app-nav";

export type Account = { id: string; displayName: string; roleLabel: string; permissions: string[]; mustChangePassword: boolean };

export function AppShell({
  children,
  width = "full",
  account = null,
  licenseNotice = null,
  support = null,
}: {
  children: React.ReactNode;
  width?: "full" | "medium" | "narrow";
  account?: Account | null;
  licenseNotice?: string | null;
  support?: string | null;
}) {
  const pathname=usePathname();
  if(pathname==="/setup")return <div className="setup-shell">{children}</div>;
  if(pathname==="/login")return <>{children}</>;
  // Printable documents render without the navigation.
  if(pathname?.endsWith("/print"))return <div className="print-shell">{children}</div>;
  const mainClass =
    width === "narrow"
      ? "app-main app-main--narrow"
      : width === "medium"
        ? "app-main app-main--medium"
        : "app-main";

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link href="/" className="app-brand">
          Sinkur
        </Link>
        <AppNav permissions={account?.permissions ?? null} />
        {support && <div className="sidebar-account"><a href={`mailto:${support}`}>Contact support</a></div>}
        {account && (
          <div className="sidebar-account">
            <Link href="/account" title={account.roleLabel}>{account.displayName}</Link>
            <button className="text-action" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.assign("/login"); }}>Sign out</button>
          </div>
        )}
      </aside>
      <div className={mainClass}>
        {licenseNotice && (
          <p className="license-banner" role="status">
            {licenseNotice}{" "}
            {(!account || account.permissions.includes("users.manage")) && <Link href="/settings/license">Manage license</Link>}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}