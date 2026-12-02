import Link from "next/link";
import { AppNav } from "./app-nav";

export function AppShell({
  children,
  width = "full",
}: {
  children: React.ReactNode;
  width?: "full" | "medium" | "narrow";
}) {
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