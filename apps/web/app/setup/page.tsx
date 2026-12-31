import { redirect } from "next/navigation";
import { apiGet } from "@/lib/server-api";
import { BusinessProfileForm, type ProfileResponse } from "@/components/business-profile-form";
import type { HistoryOptions } from "./history-review";
import { SetupWizard, type SetupData } from "./wizard";
import "./wizard.css";
export const dynamic="force-dynamic";
export default async function SetupPage({searchParams}:{searchParams:Promise<{import?:string}>}){
 const tenant=process.env.DEV_TENANT_ID;const params=await searchParams;
 let state:{completed:boolean}|null=null,data:SetupData|null=null,profile:ProfileResponse|null=null;
 if(tenant)try{const [nextState,workspace,historyOptions,nextProfile]=await Promise.all([apiGet<{completed:boolean}>(`/v1/tenants/${tenant}/email-workspace/setup`),apiGet<Omit<SetupData,"historyOptions">>(`/v1/tenants/${tenant}/email-workspace`),apiGet<HistoryOptions>(`/v1/tenants/${tenant}/email-workspace/history`,"admin").catch(()=>null),apiGet<ProfileResponse>(`/v1/tenants/${tenant}/profile`).catch(()=>null)]);state=nextState;data={...workspace,historyOptions};profile=nextProfile;}catch{}
 if(state?.completed&&!params.import)redirect("/");
 // Step one is the business profile. Email is optional; the advanced import path (?import=...) skips straight to the importer.
 if(profile&&!profile.profile&&!params.import)return <main className="wizard"><header className="wizard-top"><strong>Sinkur</strong><span>Local setup</span></header>
  <nav className="wizard-steps" aria-label="Setup steps"><span data-active="true">01 Your business</span><span>02 Connect email (optional)</span><span>03 Today</span></nav>
  <div className="wizard-content"><p className="wizard-kicker">Welcome</p><h1>Tell Sinkur about your business.</h1><p>This takes a minute. You can connect email now or later, and change these details any time in Settings.</p>
  <BusinessProfileForm data={profile} mode="onboarding"/></div>
  <footer className="wizard-bottom">Private local workspace · No external AI service · Nothing is sent without your action</footer></main>;
 return <SetupWizard data={data} />;
}
