import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "../styles/tokens.css";
import "../styles/ui.css";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Sinkur",
  description: "Dispatch and field service",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" >
      {/* Browser extensions can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
