"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const OFFICE_PREFIXES = ["/queue"];

function NavLink({
  href,
  children,
  officeSection,
}: {
  href: string;
  children: React.ReactNode;
  officeSection?: boolean;
}) {
  const pathname = usePathname();
  const active = officeSection
    ? OFFICE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    : href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={href} data-active={active ? "true" : undefined}>
      {children}
    </Link>
  );
}

/** permissions is null in development mode (everything shown); otherwise sections follow the signed-in account. */
export function AppNav({ permissions = null }: { permissions?: string[] | null }) {
  const has = (p: string) => permissions === null || permissions.includes(p);
  const office = has("office.access");
  return (
  <nav className="app-nav" aria-label="Main">
    {office && <>
    <div className="app-nav-label">Office</div>
    <NavLink href="/">Today</NavLink>
    <NavLink href="/review">Needs review</NavLink>
    <NavLink href="/queue" officeSection>
      Dispatch queue
    </NavLink>
    <NavLink href="/tasks">Tasks</NavLink>
    <NavLink href="/calendar">Calendar</NavLink>
    <NavLink href="/customers">Customers</NavLink>
    <NavLink href="/jobs">Jobs</NavLink>
    <NavLink href="/properties">Property Book</NavLink>
    <NavLink href="/invoices">Invoices</NavLink>
    <NavLink href="/agreements">Agreements</NavLink>
    <NavLink href="/team">Team</NavLink>
    <div className="app-nav-label">Email &amp; imports</div>
    <NavLink href="/email-workspace">Project inbox</NavLink>
    <NavLink href="/mailbox-analysis">Mailbox intelligence</NavLink>
    <div className="app-nav-label">Insights</div>
    <NavLink href="/revenue-recovery">Revenue recovery</NavLink>
    <NavLink href="/dispatch-assistant">Dispatch assistant</NavLink>
    <NavLink href="/profitability">Job profitability</NavLink>
    </>}
    {has("field.access") && <>
    <div className="app-nav-label">Field</div>
    <NavLink href="/my-jobs">My jobs</NavLink>
    <NavLink href="/field-copilot">Field copilot</NavLink>
    </>}
    {(has("settings.manage") || has("users.manage") || has("backup.manage")) && <div className="app-nav-label">Settings</div>}
    {has("settings.manage") && <>
    <NavLink href="/settings/business">Business profile</NavLink>
    <NavLink href="/settings/email">Email accounts</NavLink>
    <NavLink href="/settings/billing">Invoices and proposals</NavLink>
    </>}
    {has("users.manage") && <NavLink href="/settings/users">Users and roles</NavLink>}
    {(has("backup.manage") || has("users.manage")) && <NavLink href="/settings/security">Security and backups</NavLink>}
    {has("users.manage") && <NavLink href="/settings/license">License</NavLink>}
  </nav>
  );
}
