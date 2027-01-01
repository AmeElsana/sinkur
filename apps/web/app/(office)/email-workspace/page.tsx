import { apiGet } from "@/lib/server-api";
import { EmailWorkspace, type Workspace } from "./workspace";
export const dynamic="force-dynamic";
export default async function Page(){
  let data:Workspace|null=null;
  const tenant=process.env.DEV_TENANT_ID;
  if(tenant)try{data=await apiGet<Workspace>(`/v1/tenants/${tenant}/email-workspace`);}catch{}
  // The customer list for "Create job". Only people who may publish jobs get it; others see no button.
  if(tenant&&data)try{data.customers=(await apiGet<{customers:Workspace["customers"]}>(`/v1/tenants/${tenant}/email-workspace/history`)).customers;}catch{}
  return <EmailWorkspace data={data}/>;
}
