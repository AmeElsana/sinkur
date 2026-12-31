export const PERMISSIONS = [
  "office.access",      // office pages and read access to customers, jobs, invoices
  "records.review",     // accept, correct and reject records from email
  "schedule.manage",    // appointments, dispatch, tasks for others
  "billing.finalize",   // finalize invoices, set invoice numbers, record payments
  "settings.manage",    // business profile, numbering, proposal policy, templates, directory, email accounts
  "users.manage",       // local accounts, roles and permissions
  "backup.manage",      // create and restore backups
  "field.access",       // technician views of assigned jobs
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const ROLE_PRESETS = ["owner", "office_manager", "dispatcher", "technician", "accountant"] as const;
export type RolePreset = (typeof ROLE_PRESETS)[number];

export const PRESET_PERMISSIONS: Record<RolePreset, readonly Permission[]> = {
  owner: PERMISSIONS,
  office_manager: ["office.access", "records.review", "schedule.manage", "billing.finalize", "settings.manage", "field.access"],
  dispatcher: ["office.access", "records.review", "schedule.manage", "field.access"],
  technician: ["field.access"],
  accountant: ["office.access", "billing.finalize"],
};
/** Base role used by older code paths (staff_memberships.role). */
export const PRESET_BASE_ROLE: Record<RolePreset, "admin" | "dispatcher" | "technician"> = {
  owner: "admin", office_manager: "admin", dispatcher: "dispatcher", technician: "technician", accountant: "dispatcher",
};
export const PRESET_LABELS: Record<RolePreset, string> = { owner: "Owner", office_manager: "Office manager", dispatcher: "Dispatcher", technician: "Technician", accountant: "Accountant" };

export type PermissionOverrides = { grant?: string[]; revoke?: string[] };
export function isRolePreset(v: unknown): v is RolePreset { return typeof v === "string" && (ROLE_PRESETS as readonly string[]).includes(v); }
export function validOverrides(v: unknown): PermissionOverrides | null {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const ok = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((p) => (PERMISSIONS as readonly string[]).includes(p as string)));
  if (!ok(o.grant) || !ok(o.revoke)) return null;
  return { grant: [...new Set((o.grant as string[] | undefined) ?? [])], revoke: [...new Set((o.revoke as string[] | undefined) ?? [])] };
}
/** Preset permissions plus grants minus revocations. The owner can never lose users.manage (avoids lock-out). */
export function effectivePermissions(preset: RolePreset, overrides: PermissionOverrides = {}): Permission[] {
  const set = new Set<string>(PRESET_PERMISSIONS[preset]);
  for (const p of overrides.grant ?? []) set.add(p);
  for (const p of overrides.revoke ?? []) if (!(preset === "owner" && (p === "users.manage" || p === "settings.manage"))) set.delete(p);
  return PERMISSIONS.filter((p) => set.has(p));
}
