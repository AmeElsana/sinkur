"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { AppNav } from "./app-nav";

export function AppShell({
  children,
  width = "full",
}: {
  children: React.ReactNode;
  width?: "full" | "medium" | "narrow";
}) {
  const pathname=usePathname();
  if(pathname==="/setup")return <div className="setup-shell">{children}</div>;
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
        <AppNav />
      </aside>
      <div className={mainClass}>{children}</div>
    </div>
  );
}