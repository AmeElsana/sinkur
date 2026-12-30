import { redirect } from "next/navigation";
import { apiGet } from "@/lib/server-api";
import { SetupWizard, type SetupData } from "./wizard";
export const dynamic="force-dynamic";
export default async function SetupPage({searchParams}:{searchParams:Promise<{import?:string}>}){
 const tenant=process.env.DEV_TENANT_ID;const params=await searchParams;
 let state:{completed:boolean}|null=null,data:SetupData|null=null;
 if(tenant)try{[state,data]=await Promise.all([apiGet<{completed:boolean}>(`/v1/tenants/${tenant}/email-workspace/setup`),apiGet<SetupData>(`/v1/tenants/${tenant}/email-workspace`)]);}catch{}
 if(state?.completed&&params.import!=="clients")redirect("/");
 return <SetupWizard data={data} />;
}
