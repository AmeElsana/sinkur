import { apiGet } from "@/lib/server-api";
import { MailboxView,type MailboxData } from "./workspace";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{account?:string}>}){
 const p=await searchParams;const tenant=process.env.DEV_TENANT_ID;let data:MailboxData|null=null;
 if(tenant)try{data=await apiGet<MailboxData>(`/v1/tenants/${tenant}/mailbox-analysis${p.account?"?account="+encodeURIComponent(p.account):""}`,"admin");}catch{}
 return <MailboxView data={data}/>;
}
