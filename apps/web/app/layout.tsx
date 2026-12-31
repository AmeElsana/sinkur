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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" >
      {/* Browser extensions can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <AppShell account={await currentAccount()}>{children}</AppShell>
      </body>
    </html>
  );
}
