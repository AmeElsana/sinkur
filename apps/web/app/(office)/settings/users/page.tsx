import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { UsersManager, type UserRow, type RoleRow } from "./users-manager";
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const data = tenant ? await apiGet<{ items: UserRow[]; roles: RoleRow[]; permissions: string[] }>(`/v1/tenants/${tenant}/users`, "admin").catch(() => null) : null;
  return (
    <>
      <PageHeader title="Users and roles" lead="Everyone who signs in to Sinkur on this computer or your office network. Start from a role, then add or remove individual permissions." />
      {!data ? <p className="alert alert--error">You do not have access to user management, or it is unavailable.</p> : <UsersManager users={data.items} roles={data.roles} permissions={data.permissions} />}
    </>
  );
}
