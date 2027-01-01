import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/ui.css";
import { cookies } from "next/headers";
import { AppShell, type Account } from "@/components/app-shell";
import { identityHeaders, SESSION_COOKIE } from "@/lib/session";

export const metadata: Metadata = {
  title: "Sinkur",
  description: "Dispatch and field service",
};

async function currentAccount(): Promise<Account | null> {
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant || !(await cookies()).get(SESSION_COOKIE)) return null;
  const res = await fetch(`${process.env.API_URL ?? "http://127.0.0.1:3001"}/v1/tenants/${tenant}/auth/me`, { headers: await identityHeaders(), cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json()) as { user: Account | null };
  return data.user;
}

/** A license warning for the top of every page. Never blocks; an unavailable API simply shows nothing. */
async function licenseNotice(): Promise<string | null> {
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return null;
  const res = await fetch(`${process.env.API_URL ?? "http://127.0.0.1:3001"}/v1/tenants/${tenant}/license`, { headers: await identityHeaders(), cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const s = (await res.json()) as { notice: string; message: string };
  return s.notice === "warning" ? s.message : null;
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const contact = process.env.SINKUR_SUPPORT_EMAIL?.trim() ?? "";
  const support = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(contact) ? contact : null;
  return (
    <html lang="en" >
      {/* Browser extensions can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <AppShell support={support} account={await currentAccount()} licenseNotice={await licenseNotice()}>{children}</AppShell>
      </body>
    </html>
  );
}
