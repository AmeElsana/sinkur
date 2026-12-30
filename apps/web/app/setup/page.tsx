import { redirect } from "next/navigation";
import { apiGet } from "@/lib/server-api";
import type { HistoryOptions } from "./history-review";
import { SetupWizard, type SetupData } from "./wizard";
export const dynamic="force-dynamic";
export default async function SetupPage({searchParams}:{searchParams:Promise<{import?:string}>}){
 const tenant=process.env.DEV_TENANT_ID;const params=await searchParams;
 let state:{completed:boolean}|null=null,data:SetupData|null=null;
 if(tenant)try{const [nextState,workspace,historyOptions]=await Promise.all([apiGet<{completed:boolean}>(`/v1/tenants/${tenant}/email-workspace/setup`),apiGet<Omit<SetupData,"historyOptions">>(`/v1/tenants/${tenant}/email-workspace`),apiGet<HistoryOptions>(`/v1/tenants/${tenant}/email-workspace/history`,"admin").catch(()=>null)]);state=nextState;data={...workspace,historyOptions};}catch{}
 if(state?.completed&&params.import!=="clients")redirect("/");
 return <SetupWizard data={data} />;
}
