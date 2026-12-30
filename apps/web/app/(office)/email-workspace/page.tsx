import { apiGet } from "@/lib/server-api";
import { EmailWorkspace, type Workspace } from "./workspace";
export const dynamic="force-dynamic";
export default async function Page(){
  let data:Workspace|null=null;
  if(process.env.DEV_TENANT_ID)try{data=await apiGet<Workspace>(`/v1/tenants/${process.env.DEV_TENANT_ID}/email-workspace`);}catch{}
  return <EmailWorkspace data={data}/>;
}
